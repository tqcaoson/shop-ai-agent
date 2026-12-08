// Hành động ghi do Agent đề xuất và yêu cầu duyệt của nhân viên.
//
// Luồng an toàn:
// 1. Agent chỉ ĐỀ XUẤT (pendingAction), không tự thực thi.
// 2. Người dùng bấm Xác nhận trong chatbox -> POST /agent/actions/confirm.
// 3. Backend kiểm tra lại mọi điều kiện tại thời điểm xác nhận (quyền,
//    sở hữu, trạng thái đơn, tồn kho) rồi mới chạy qua service nghiệp vụ.
// Đề xuất hết hạn sau 5 phút và chỉ dùng được một lần, đúng người đề xuất.
//
// Hủy đơn giá trị lớn không đi qua luồng trên: tạo yêu cầu duyệt trong
// bảng agent_approval_requests, nhân viên duyệt ở trang quản trị thì
// đơn mới được hủy.
import { randomUUID } from "node:crypto";
import { db, nowIso, uid } from "../../../../../packages/database/src/db";
import type {
  ApprovalRequestProposal,
  PendingActionProposal,
} from "../../../../../packages/shared-types/src/index";
import { config } from "../../config";
import { HttpError } from "../../lib/errors";
import type { AuthedRequest } from "../../lib/middleware";

type User = NonNullable<AuthedRequest["user"]>;
import { addCartItem, clearCart } from "../cart/cart.service";
import { cancelOrder, createOrderFromItems, isStaff } from "../orders/orders.service";

const ACTION_TTL_MS = 5 * 60 * 1000;

interface StoredAction extends PendingActionProposal {
  id: string;
  userId: string;
  expiresAt: number;
}

// Lưu trong bộ nhớ tiến trình: đủ cho MVP một instance API. Chạy nhiều
// instance thì chuyển sang Redis/DB dùng chung.
const pendingActions = new Map<string, StoredAction>();

export function storePendingAction(userId: string, proposal: PendingActionProposal) {
  const action: StoredAction = {
    ...proposal,
    id: randomUUID(),
    userId,
    expiresAt: Date.now() + ACTION_TTL_MS,
  };
  pendingActions.set(action.id, action);
  return { id: action.id, type: action.type, summary: action.summary, expiresInSeconds: 300 };
}

function takePendingAction(userId: string, actionId: string): StoredAction {
  const action = pendingActions.get(actionId);
  if (!action || action.userId !== userId) {
    throw new HttpError(404, "Đề xuất này không còn hiệu lực, bạn nhắn lại yêu cầu giúp mình nhé.");
  }
  // Dùng một lần: lấy ra là xóa, kể cả khi thực thi thất bại.
  pendingActions.delete(actionId);
  if (action.expiresAt < Date.now()) {
    throw new HttpError(410, "Đề xuất đã hết hạn (quá 5 phút), bạn nhắn lại yêu cầu giúp mình nhé.");
  }
  return action;
}

export function rejectPendingAction(userId: string, actionId: string) {
  const action = pendingActions.get(actionId);
  if (action && action.userId === userId) pendingActions.delete(actionId);
  return { ok: true, message: "Đã bỏ qua đề xuất, không có thay đổi nào được thực hiện." };
}

/** Thực thi hành động người dùng vừa xác nhận, kiểm tra lại toàn bộ. */
export function confirmPendingAction(user: User, actionId: string) {
  const action = takePendingAction(user.id, actionId);

  if (action.type === "ADD_TO_CART") {
    const variantId = String(action.payload.variant_id || "");
    const quantity = Number(action.payload.quantity || 1);
    const cart = addCartItem(user.id, variantId, quantity);
    return { ok: true, message: "Đã thêm vào giỏ hàng.", cart };
  }

  if (action.type === "CREATE_ORDER") {
    const items = (action.payload.items || []) as { variant_id: string; quantity: number }[];
    try {
      const { order } = createOrderFromItems(
        user.id,
        items,
        "Đặt qua trợ lý AI",
        `agent-action-${action.id}`,
      );
      if (action.payload.from_cart) clearCart(user.id);
      const o = order as { order_number: string; total_amount: number };
      return {
        ok: true,
        message: `Đặt hàng thành công! Mã đơn ${o.order_number}, tổng ${o.total_amount.toLocaleString("vi-VN")} VND. Shop sẽ xác nhận và giao hàng sớm nhất.`,
        order,
      };
    } catch (error) {
      // Hết hàng giữa lúc đề xuất và xác nhận: báo rõ, không tạo đơn.
      if (error instanceof Error && error.message.startsWith("Hết hàng")) {
        throw new HttpError(400, `${error.message}. Đơn chưa được tạo, bạn chọn sản phẩm khác giúp mình nhé.`);
      }
      throw error;
    }
  }

  if (action.type === "CANCEL_ORDER") {
    const orderId = String(action.payload.order_id || "");
    const order = db.prepare("SELECT * FROM orders WHERE id=?").get(orderId) as
      | { id: string; user_id: string; order_number: string; total_amount: number; status: string }
      | undefined;
    if (!order) throw new HttpError(404, "Không tìm thấy đơn hàng.");
    if (!isStaff(user) && order.user_id !== user.id) {
      throw new HttpError(403, "Bạn chỉ được hủy đơn hàng của mình.");
    }
    // Đơn lớn không bao giờ hủy trực tiếp qua chat, kể cả khi đề xuất
    // được tạo trước lúc ngưỡng thay đổi.
    if (order.total_amount >= config.largeOrderThreshold && !isStaff(user)) {
      const request = createApprovalRequest(user.id, {
        type: "CANCEL_LARGE_ORDER",
        orderId: order.id,
        orderNumber: order.order_number,
        total: order.total_amount,
      });
      return {
        ok: true,
        message: `Đơn ${order.order_number} có giá trị lớn nên cần nhân viên duyệt trước khi hủy. Mình đã gửi yêu cầu duyệt (mã ${String(request.id).slice(0, 8)}), shop sẽ xử lý sớm nhất.`,
        approvalRequest: request,
      };
    }
    const cancelled = cancelOrder(orderId, user, true) as { order_number: string };
    return {
      ok: true,
      message: `Đã hủy đơn ${cancelled.order_number}. Tồn kho đã được hoàn lại.`,
      order: cancelled,
    };
  }

  throw new HttpError(400, "Loại hành động không được hỗ trợ.");
}

/**
 * Tạo yêu cầu duyệt hủy đơn lớn. Nếu đơn đã có yêu cầu đang chờ thì
 * trả lại yêu cầu cũ, không tạo trùng.
 */
export function createApprovalRequest(userId: string, proposal: ApprovalRequestProposal) {
  const existing = db
    .prepare(
      "SELECT * FROM agent_approval_requests WHERE order_id=? AND status='PENDING' ORDER BY created_at DESC",
    )
    .get(proposal.orderId) as Record<string, unknown> | undefined;
  if (existing) return existing;

  const id = uid();
  db.prepare(
    "INSERT INTO agent_approval_requests (id, user_id, type, order_id, order_number, total_amount, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)",
  ).run(id, userId, proposal.type, proposal.orderId, proposal.orderNumber, proposal.total, nowIso());
  return db.prepare("SELECT * FROM agent_approval_requests WHERE id=?").get(id) as Record<
    string,
    unknown
  >;
}

/** Danh sách yêu cầu duyệt cho trang quản trị, kèm email khách. */
export function listApprovalRequests() {
  return db
    .prepare(
      `SELECT r.*, u.email AS customer_email, u.name AS customer_name, o.status AS order_status
       FROM agent_approval_requests r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN orders o ON o.id = r.order_id
       ORDER BY CASE r.status WHEN 'PENDING' THEN 0 ELSE 1 END, r.created_at DESC
       LIMIT 50`,
    )
    .all();
}

/** Nhân viên duyệt hoặc từ chối yêu cầu hủy đơn lớn. */
export function decideApprovalRequest(staff: User, requestId: string, approve: boolean) {
  const request = db
    .prepare("SELECT * FROM agent_approval_requests WHERE id=?")
    .get(requestId) as
    | { id: string; order_id: string; order_number: string; status: string }
    | undefined;
  if (!request) throw new HttpError(404, "Không tìm thấy yêu cầu duyệt.");
  if (request.status !== "PENDING") {
    throw new HttpError(400, "Yêu cầu này đã được xử lý trước đó.");
  }

  if (!approve) {
    db.prepare(
      "UPDATE agent_approval_requests SET status='REJECTED', decided_by=?, decided_at=? WHERE id=?",
    ).run(staff.id, nowIso(), requestId);
    return { ok: true, message: `Đã từ chối yêu cầu hủy đơn ${request.order_number}.` };
  }

  // Duyệt: hủy đơn thật (cancelOrder tự kiểm tra trạng thái PENDING và
  // hoàn tồn kho). Đơn không còn PENDING thì yêu cầu coi như bị từ chối.
  try {
    cancelOrder(request.order_id, staff, true);
  } catch (error) {
    db.prepare(
      "UPDATE agent_approval_requests SET status='REJECTED', decided_by=?, decided_at=? WHERE id=?",
    ).run(staff.id, nowIso(), requestId);
    throw error;
  }
  db.prepare(
    "UPDATE agent_approval_requests SET status='APPROVED', decided_by=?, decided_at=? WHERE id=?",
  ).run(staff.id, nowIso(), requestId);
  return { ok: true, message: `Đã duyệt và hủy đơn ${request.order_number}.` };
}
