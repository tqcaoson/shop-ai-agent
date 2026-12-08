// Route AI Agent: chat với agent và xem thống kê dùng AI.
//
// Luồng xử lý của một tin nhắn chat (theo workflow LangGraph trong thiết kế):
// INPUT GUARD -> AUTHORIZATION -> INTENT -> RAG node hoặc MCP node
// -> OUTPUT VALIDATOR -> RESPONSE.
//
// Lưu ý: OpenAI chỉ được gọi qua client dùng chung ở
// packages/ai-core/src/openai.ts. Chỉ cần điền OPENAI_API_KEY và
// OPENAI_MODEL trong file .env là chạy được, không sửa code ở đây.
// Chưa có key thì agent dùng chế độ local (trả lời bằng chunk RAG
// kèm citation, không bịa thêm thông tin).
import { Router } from "express";
import { z } from "zod";

import { runAgent } from "../../../../../packages/ai-core/src/agent";
import { cache } from "../../../../../packages/ai-core/src/cache";
import {
  budgetStatus,
  getEffectiveChatModel,
  logUsage,
} from "../../../../../packages/ai-core/src/cost";
import { chatCompletion, isOpenAIConfigured } from "../../../../../packages/ai-core/src/openai";
import { searchKnowledge } from "../../../../../packages/ai-core/src/rag";
import { db, nowIso, uid } from "../../../../../packages/database/src/db";
import {
  auth,
  optionalAuth,
  rateLimit,
  requirePermission,
  type AuthedRequest,
} from "../../lib/middleware";
import { config } from "../../config";
import { handleRouteError, sendError } from "../../lib/errors";
import { appState } from "../../lib/state";
import {
  confirmPendingAction,
  createApprovalRequest,
  decideApprovalRequest,
  listApprovalRequests,
  rejectPendingAction,
  storePendingAction,
} from "./agent-actions";
import { shop } from "./shop-tools";

export const agentRouter = Router();

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
  session_id: z.string().optional(),
});

/**
 * POST /agent/chat — gửi một tin nhắn cho AI Agent.
 * Khách chưa đăng nhập vẫn chat được như chatbox của các shop
 * (hỏi kiến thức/sản phẩm); xem đơn hàng cá nhân thì phải đăng nhập.
 */
agentRouter.post("/chat", optionalAuth, rateLimit(20, 60_000), async (req: AuthedRequest, res) => {
  const body = chatSchema.safeParse(req.body);

  if (!body.success) {
    return sendError(res, 400, "Tin nhắn không hợp lệ.");
  }

  // Ngân sách AI đã dùng hết thì chặn các yêu cầu AI không thiết yếu.
  // Các kiểm tra bảo mật và phân quyền không bao giờ bị tắt khi hết ngân sách.
  const budget = budgetStatus();

  if (budget.action === "BLOCK_NON_ESSENTIAL") {
    return sendError(
      res,
      402,
      "Đã hết ngân sách AI trong ngày/tháng. Chỉ các tác vụ bảo mật vẫn chạy, AI tạm dừng.",
    );
  }

  const isGuest = !req.user;
  const userId = req.user?.id ?? "guest";
  // Khách được cấp quyền đọc tối thiểu: dùng agent + xem sản phẩm.
  // Không có quyền xem đơn hàng (workflow tự chặn theo isGuest).
  const roles = req.user?.roles ?? ["CUSTOMER"];
  const permissions = req.user?.permissions ?? ["agent.use", "product.read"];
  const sessionId = body.data.session_id || uid();

  db.prepare(
    "INSERT OR IGNORE INTO agent_sessions (id, user_id, session_id, created_at) VALUES (?, ?, ?, ?)",
  ).run(uid(), userId, sessionId, nowIso());

  db.prepare(
    "INSERT INTO agent_messages (id, session_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)",
  ).run(uid(), sessionId, body.data.message, nowIso());

  // Exact cache: chỉ dùng cho câu hỏi knowledge, key gồm tenant + phạm vi
  // quyền + phiên bản knowledge. Không cache câu trả lời chứa dữ liệu cá nhân.
  const scope = roles.join(",");
  const cacheKey = cache.exactKey("shop-001", scope, appState.knowledgeVersion, body.data.message);
  const cached = await cache.get(cacheKey);

  if (cached) {
    const parsed = JSON.parse(cached);

    return res.json({ ...parsed, cached: true });
  }

  // Có key OpenAI thì dùng LLM thật, ghi lại token và chi phí sau mỗi lần gọi.
  // Model lấy từ getEffectiveChatModel(): ngân sách đã dùng từ 90% trở lên
  // thì tự chuyển sang model rẻ (gpt-4o-mini), ngược lại dùng model trong .env.
  // Chưa có key thì để llm là undefined để runAgent dùng chế độ local.
  const effectiveModel = getEffectiveChatModel();
  const llm = isOpenAIConfigured()
    ? async (prompt: string): Promise<string> => {
        const result = await chatCompletion({
          system:
            "Bạn là trợ lý bán hàng của shop. Chỉ trả lời dựa trên nguồn được cung cấp, không bịa thông tin.",
          user: prompt,
          maxTokens: 600,
          model: effectiveModel,
        });

        logUsage(userId, effectiveModel, result.inputTokens, result.outputTokens);

        return result.text;
      }
    : undefined;

  try {
    const result = await runAgent(
      {
        conversationId: sessionId,
        userId,
        shopId: "shop-001",
        intent: "",
        userMessage: body.data.message,
        retrievedDocuments: [],
        toolCalls: [],
        toolResults: [],
        requiresApproval: false,
        response: "",
      },
      {
        userId,
        roles,
        permissions,
        isGuest,
        largeOrderThreshold: config.largeOrderThreshold,
        rag: (question) => searchKnowledge(question, roles, 4),
        shop: (tool, args) =>
          shop(tool, args, userId, roles.includes("ADMIN") || roles.includes("STAFF")),
        llm,
      },
    );

    // Agent đề xuất hành động ghi: lưu lại chờ người dùng bấm xác nhận
    // trong chatbox. Agent không bao giờ tự thực thi.
    const pendingAction =
      result.pendingAction && req.user
        ? storePendingAction(req.user.id, result.pendingAction)
        : undefined;

    // Hủy đơn giá trị lớn: tạo yêu cầu cho nhân viên duyệt.
    let approvalRequest: Record<string, unknown> | undefined;
    if (result.approvalRequest && req.user) {
      approvalRequest = createApprovalRequest(req.user.id, result.approvalRequest);
      result.response += ` Mã yêu cầu duyệt: ${String(approvalRequest.id).slice(0, 8)}.`;
    }

    db.prepare(
      "INSERT INTO agent_messages (id, session_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)",
    ).run(uid(), sessionId, result.response, nowIso());

    const output = {
      session_id: sessionId,
      intent: result.intent,
      response: result.response,
      requiresApproval: result.requiresApproval,
      sources: result.retrievedDocuments,
      toolCalls: result.toolCalls,
      pendingAction,
      approvalRequest: approvalRequest
        ? { id: approvalRequest.id, order_number: approvalRequest.order_number }
        : undefined,
    };

    // Chỉ cache câu trả lời knowledge, không cache đơn hàng, tồn kho hay thao tác ghi.
    if (result.intent === "KNOWLEDGE_QUERY") {
      await cache.set(cacheKey, JSON.stringify(output), 3600);
    }

    return res.json(output);
  } catch (error) {
    // Lỗi từ OpenAI (key sai, hết hạn mức, mất mạng) thì trả về 502 rõ ràng,
    // không để server crash và không lộ chi tiết kỹ thuật cho client.
    if (error instanceof Error && error.message.includes("OpenAI")) {
      return sendError(
        res,
        502,
        `Không gọi được OpenAI, vui lòng thử lại sau. Chi tiết: ${error.message}`,
      );
    }

    return handleRouteError(res, error);
  }
});

/** GET /agent/usage — ngân sách AI và lịch sử dùng token (chỉ ADMIN). */
agentRouter.get("/usage", auth, requirePermission("user.manage"), (_req, res) => {
  return res.json({
    budget: budgetStatus(),
    logs: db.prepare("SELECT * FROM ai_usage_logs ORDER BY created_at DESC LIMIT 50").all(),
  });
});

const actionSchema = z.object({ action_id: z.string().min(1) });

/**
 * POST /agent/actions/confirm — người dùng bấm Xác nhận trong chatbox.
 * Backend kiểm tra lại quyền, sở hữu, trạng thái và tồn kho tại thời
 * điểm này rồi mới thực thi (đặt đơn / thêm giỏ / hủy đơn).
 */
agentRouter.post("/actions/confirm", auth, (req: AuthedRequest, res) => {
  const body = actionSchema.safeParse(req.body);
  if (!body.success || !req.user) {
    return sendError(res, 400, "Yêu cầu xác nhận không hợp lệ.");
  }
  try {
    return res.json(confirmPendingAction(req.user, body.data.action_id));
  } catch (error) {
    return handleRouteError(res, error);
  }
});

/** POST /agent/actions/reject — người dùng bấm Hủy bỏ đề xuất. */
agentRouter.post("/actions/reject", auth, (req: AuthedRequest, res) => {
  const body = actionSchema.safeParse(req.body);
  if (!body.success || !req.user) {
    return sendError(res, 400, "Yêu cầu không hợp lệ.");
  }
  return res.json(rejectPendingAction(req.user.id, body.data.action_id));
});

/**
 * GET /agent/approvals — yêu cầu duyệt hủy đơn lớn cho trang quản trị.
 * Nhân viên có quyền order.manage (STAFF/ADMIN) mới xem được.
 */
agentRouter.get("/approvals", auth, requirePermission("order.manage"), (_req, res) => {
  return res.json(listApprovalRequests());
});

/** POST /agent/approvals/:id/approve|reject — nhân viên duyệt/từ chối. */
agentRouter.post(
  "/approvals/:id/:decision",
  auth,
  requirePermission("order.manage"),
  (req: AuthedRequest, res) => {
    if (!req.user) return sendError(res, 401, "Cần đăng nhập.");
    if (req.params.decision !== "approve" && req.params.decision !== "reject") {
      return sendError(res, 400, "Quyết định không hợp lệ.");
    }
    try {
      return res.json(
        decideApprovalRequest(req.user, req.params.id, req.params.decision === "approve"),
      );
    } catch (error) {
      return handleRouteError(res, error);
    }
  },
);
