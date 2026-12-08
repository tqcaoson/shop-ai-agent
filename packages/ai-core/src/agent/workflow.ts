// Workflow của agent — dạng các node của LangGraph, chạy tuần tự:
// INPUT GUARD -> AUTHORIZATION (backend cấp, LLM không được sửa)
// -> INTENT -> RAG node hoặc MCP node -> OUTPUT VALIDATOR -> RESPONSE.
// Intent KHÔNG quyết định authorization: backend kiểm tra lại trước mỗi tool.
import type { AgentState } from "../../../shared-types/src/index.js";
import { inputGuard, outputGuard, refusalNoSource } from "../../../security/src/guardrails.js";
import {
  detectBlockedReason,
  extractOrderNumber,
  extractQuantity,
  extractSize,
} from "./action-parse.js";
import { classifyIntent } from "./intent.js";
import { SYSTEM_PROMPT, buildOrderPrompt, buildProductPrompt, buildRagPrompt } from "./prompts.js";

export interface AgentContext {
  userId: string;
  roles: string[];
  permissions: string[];
  // Khách chưa đăng nhập vẫn chat được (hỏi kiến thức/sản phẩm như
  // chatbox của các shop), nhưng không xem được đơn hàng cá nhân.
  isGuest?: boolean;
  // Ngưỡng đơn giá trị lớn: hủy đơn từ mức này trở lên phải có nhân
  // viên duyệt, Agent không tự đề xuất hủy trực tiếp.
  largeOrderThreshold?: number;
  // Hàm do API cung cấp — agent chỉ gọi, không tự truy cập DB.
  rag: (
    q: string,
  ) => Promise<{ document: string; category: string; content: string; score: number }[]>;
  shop: (tool: string, args: Record<string, unknown>) => Promise<unknown>;
  llm?: (prompt: string) => Promise<string>;
}

/**
 * Bỏ tiêu đề markdown ("# ...") ở đầu chunk khi hiển thị câu trả lời
 * ở chế độ không có LLM, vì giao diện chat hiển thị văn bản thuần,
 * để nguyên sẽ thấy ký tự "#" thừa.
 */
function stripMarkdownHeaders(text: string): string {
  return text.replace(/^#{1,6}\s+/gm, "").trim();
}

/** Trả lời mẫu khi không có LLM: dùng đúng dữ liệu đã có, không bịa thêm. */
function formatProducts(products: { name: string; price: number; id: string }[]): string {
  return products.length
    ? "Mình tìm thấy:\n" +
        products
          .map((p) => `- ${p.name} - ${p.price.toLocaleString("vi-VN")} VND (id: ${p.id})`)
          .join("\n")
    : "Không tìm thấy sản phẩm phù hợp. Bạn thử từ khoá khác nhé.";
}

function formatOrders(
  orders: { order_number: string; status: string; total_amount: number }[],
): string {
  return orders.length
    ? "Đơn hàng của bạn:\n" +
        orders
          .map(
            (o) =>
              `- ${o.order_number}: ${o.status} - ${o.total_amount.toLocaleString("vi-VN")} VND`,
          )
          .join("\n")
    : "Bạn chưa có đơn hàng nào.";
}

/**
 * Dùng LLM để tổng hợp câu trả lời từ dữ liệu thật (chunk RAG hoặc kết quả tool).
 * Nếu LLM trả về rỗng hoặc bị Output Guard chặn, dùng mẫu trả lời cũ.
 */
async function synthesizeWithLlm(
  ctx: AgentContext,
  prompt: string,
  intent: string,
  hasSources: boolean,
  fallback: string,
): Promise<string> {
  if (!ctx.llm) return fallback;
  const raw = await ctx.llm(`${SYSTEM_PROMPT}\n\n${prompt}`);
  const checked = outputGuard(raw, { hasSources, intent });
  if (!checked.ok || !raw.trim()) return fallback;
  return raw;
}

export async function runAgent(input: AgentState, ctx: AgentContext): Promise<AgentState> {
  const state: AgentState = {
    ...input,
    retrievedDocuments: [],
    toolCalls: [],
    toolResults: [],
    requiresApproval: false,
    response: "",
  };

  // Node 1: INPUT GUARD — chặn prompt injection trước khi xử lý.
  const guard = inputGuard(state.userMessage);
  if (!guard.ok) {
    state.response = guard.reason || "Tin nhắn bị chặn.";
    return state;
  }

  // Node 2: AUTHORIZATION — identity do backend cấp, không tin LLM.
  if (!ctx.permissions.includes("agent.use")) {
    state.response = "Bạn không có quyền dùng AI Agent.";
    return state;
  }

  // Node 3: INTENT.
  state.intent = classifyIntent(state.userMessage);

  // Node 4a: RAG — câu hỏi kiến thức hoặc chưa rõ ý định.
  if (state.intent === "KNOWLEDGE_QUERY" || state.intent === "UNKNOWN") {
    const docs = await ctx.rag(state.userMessage);
    state.retrievedDocuments = docs;
    if (!docs.length) {
      state.response = refusalNoSource();
      return state;
    }
    const context = docs
      .map((d: { document: string; content: string }) => `[${d.document}] ${d.content}`)
      .join("\n---\n");
    const citation = "\n\nNguồn: " + docs.map((d: { document: string }) => d.document).join(", ");
    if (ctx.llm) {
      const raw = await synthesizeWithLlm(
        ctx,
        buildRagPrompt(context, state.userMessage),
        state.intent,
        true,
        docs
          .map(
            (d: { document: string; content: string }) =>
              `${stripMarkdownHeaders(d.content)}\n(Nguồn: ${d.document})`,
          )
          .join("\n\n"),
      );
      state.response = raw.includes("Nguồn:") ? raw : raw + citation;
    } else {
      // Chế độ không có LLM: trả lời bằng chính chunk, kèm citation, không bịa thêm.
      state.response = docs
        .map(
          (d: { document: string; content: string }) =>
            `${stripMarkdownHeaders(d.content)}\n(Nguồn: ${d.document})`,
        )
        .join("\n\n");
    }
    return state;
  }

  // Node 4b: yêu cầu ngoài quyền / của người khác -> chặn rõ ràng,
  // không thực thi và không lộ dữ liệu của người khác.
  if (state.intent === "BLOCKED_ACTION") {
    const reason = detectBlockedReason(state.userMessage);
    const isStaff = ctx.roles.includes("ADMIN") || ctx.roles.includes("STAFF");
    if (reason === "OTHER_USER") {
      state.response =
        "Mình chỉ hỗ trợ trên tài khoản của chính bạn thôi, không xem/đặt/hủy đơn của người khác được. Bạn cần kiểm tra đơn của mình thì cứ hỏi \"đơn hàng của tôi\" nhé.";
    } else if (isStaff) {
      state.response =
        "Việc quản trị này bạn làm ở trang Quản trị (/admin) giúp mình nhé, chat AI không thực hiện thao tác quản trị để tránh sai sót.";
    } else {
      state.response =
        "Yêu cầu này nằm ngoài quyền của tài khoản khách hàng nên mình không thực hiện được. Mình có thể giúp bạn tìm sản phẩm, đặt hàng, hủy đơn của bạn hoặc tra chính sách của shop.";
    }
    return state;
  }

  // Node 4c: MCP — PRODUCT / ORDER / CART / PURCHASE / CANCEL.
  if (state.intent === "PRODUCT_QUERY") {
    const products = (await ctx.shop("search_products", { q: state.userMessage })) as {
      name: string;
      price: number;
      id: string;
    }[];
    state.toolCalls = [{ tool: "search_products" }];
    state.toolResults = products;
    const fallback = formatProducts(products);
    state.response = products.length
      ? await synthesizeWithLlm(
          ctx,
          buildProductPrompt(JSON.stringify(products), state.userMessage),
          state.intent,
          true,
          fallback,
        )
      : fallback;
    return state;
  }

  if (state.intent === "ORDER_QUERY") {
    if (ctx.isGuest) {
      state.response =
        "Bạn cần đăng nhập để mình kiểm tra đơn hàng của bạn. Đăng nhập xong cứ hỏi lại \"đơn hàng của tôi\" nhé.";
      return state;
    }

    // Hỏi đích danh một mã đơn: kiểm tra sở hữu trước khi trả lời.
    const orderNumber = extractOrderNumber(state.userMessage);
    if (orderNumber) {
      const result = (await ctx.shop("get_order_by_number", {
        order_number: orderNumber,
      })) as {
        found: boolean;
        is_mine: boolean;
        order: { order_number: string; status: string; total_amount: number } | null;
      };
      state.toolCalls = [{ tool: "get_order_by_number" }];
      if (!result.found) {
        state.response = `Mình không tìm thấy đơn ${orderNumber}. Bạn kiểm tra lại mã đơn giúp mình nhé.`;
        return state;
      }
      if (!result.order) {
        state.response = `Đơn ${orderNumber} không thuộc tài khoản của bạn nên mình không thể xem giúp được. Mình chỉ tra được đơn của chính bạn thôi.`;
        return state;
      }
      state.response = formatOrders([result.order]);
      return state;
    }

    const orders = (await ctx.shop("list_my_orders", {})) as {
      order_number: string;
      status: string;
      total_amount: number;
    }[];
    state.toolCalls = [{ tool: "list_my_orders" }];
    state.toolResults = orders;
    const fallback = formatOrders(orders);
    state.response = orders.length
      ? await synthesizeWithLlm(
          ctx,
          buildOrderPrompt(JSON.stringify(orders), state.userMessage),
          state.intent,
          true,
          fallback,
        )
      : fallback;
    return state;
  }

  // Các hành động ghi (đặt đơn, thêm giỏ, hủy đơn): Agent chỉ ĐỀ XUẤT,
  // người dùng bấm xác nhận thì backend kiểm tra lại rồi mới thực thi.
  if (
    state.intent === "PURCHASE_ACTION" ||
    state.intent === "CART_ACTION" ||
    state.intent === "CANCEL_ORDER"
  ) {
    return proposeAction(state, ctx);
  }

  return state;
}

type Variant = {
  id: string;
  sku: string;
  attributes: string;
  price: number;
  stock_quantity: number;
};
type Product = {
  id: string;
  name: string;
  price: number;
  variants: Variant[];
};
type OrderRow = {
  id: string;
  order_number: string;
  status: string;
  total_amount: number;
};

const money = (n: number) => `${n.toLocaleString("vi-VN")} VND`;

function variantLabel(variant: Variant): string {
  try {
    const attrs = JSON.parse(variant.attributes || "{}") as Record<string, string>;
    const parts = Object.entries(attrs).map(
      ([key, value]) => `${key.charAt(0).toUpperCase() + key.slice(1)} ${value}`,
    );
    return parts.length > 0 ? parts.join(" · ") : variant.sku;
  } catch {
    return variant.sku;
  }
}

/**
 * Chọn đúng một sản phẩm + biến thể từ câu chat để đề xuất mua/thêm giỏ.
 * Trả về { error } khi không tìm thấy, nhiều lựa chọn ngang nhau, hoặc
 * hết hàng — Agent nói rõ lý do thay vì đoán bừa.
 */
async function pickProductVariant(
  state: AgentState,
  ctx: AgentContext,
): Promise<
  | { product: Product; variant: Variant; quantity: number; note: string }
  | { error: string }
> {
  const products = (await ctx.shop("search_products", { q: state.userMessage })) as Product[];
  state.toolCalls = [{ tool: "search_products" }];

  if (products.length === 0) {
    return {
      error:
        "Mình không tìm thấy sản phẩm nào khớp với yêu cầu của bạn. Bạn nói rõ tên sản phẩm giúp mình nhé, ví dụ: \"mua áo thun cotton\".",
    };
  }

  // Nhiều sản phẩm khác nhau cùng khớp: hỏi lại thay vì chọn bừa.
  // (search_products đã xếp sản phẩm khớp nhiều từ khóa nhất lên đầu;
  // chỉ coi là rõ ràng khi sản phẩm đầu khớp hẳn hơn sản phẩm thứ hai
  // hoặc câu chat chứa gần trọn tên của nó.)
  const normalized = state.userMessage.toLowerCase();
  const top = products[0];
  const topNameWords = top.name.toLowerCase().split(/\s+/);
  const topCoverage =
    topNameWords.filter((w) => normalized.includes(w)).length / topNameWords.length;
  if (products.length > 1 && topCoverage < 0.6) {
    const list = products
      .slice(0, 4)
      .map((p) => `- ${p.name} - ${money(p.price)}`)
      .join("\n");
    return {
      error: `Mình tìm thấy vài sản phẩm gần giống, bạn muốn chọn món nào?\n${list}\nBạn nhắn lại tên đầy đủ giúp mình nhé.`,
    };
  }

  const size = extractSize(state.userMessage);
  const variants = top.variants || [];
  let variant: Variant | undefined;
  if (size) {
    variant = variants.find((v) => variantLabel(v).toUpperCase().includes(size));
    if (!variant) {
      const sizes = variants.map(variantLabel).join(", ");
      return {
        error: `${top.name} không có size ${size}. Các lựa chọn hiện có: ${sizes}. Bạn chọn lại giúp mình nhé.`,
      };
    }
  } else {
    variant = variants.find((v) => v.stock_quantity > 0) || variants[0];
  }

  if (!variant || variant.stock_quantity <= 0) {
    return {
      error: `Rất tiếc, ${top.name}${variant ? ` (${variantLabel(variant)})` : ""} đã hết hàng. Bạn xem sản phẩm khác giúp mình nhé.`,
    };
  }

  const wanted = extractQuantity(state.userMessage);
  const quantity = Math.min(wanted, variant.stock_quantity);
  const note =
    quantity < wanted
      ? `\nLưu ý: kho chỉ còn ${variant.stock_quantity} sản phẩm nên mình đề xuất đặt ${quantity}.`
      : "";

  return { product: top, variant, quantity, note };
}

/** Đề xuất hành động ghi và chờ người dùng xác nhận. */
async function proposeAction(state: AgentState, ctx: AgentContext): Promise<AgentState> {
  if (ctx.isGuest) {
    state.response =
      "Bạn cần đăng nhập trước khi đặt hàng, thêm vào giỏ hoặc hủy đơn. Đăng nhập xong mình hỗ trợ tiếp ngay.";
    return state;
  }

  // ---- Hủy đơn ----
  if (state.intent === "CANCEL_ORDER") {
    if (!ctx.permissions.includes("order.cancel")) {
      state.response = "Tài khoản của bạn không có quyền hủy đơn nên mình không thực hiện được.";
      return state;
    }

    const threshold = ctx.largeOrderThreshold ?? 2_000_000;
    const orderNumber = extractOrderNumber(state.userMessage);
    let order: OrderRow | null = null;

    if (orderNumber) {
      const result = (await ctx.shop("get_order_by_number", {
        order_number: orderNumber,
      })) as { found: boolean; is_mine: boolean; order: OrderRow | null };
      state.toolCalls = [{ tool: "get_order_by_number" }];
      if (!result.found) {
        state.response = `Mình không tìm thấy đơn ${orderNumber}. Bạn kiểm tra lại mã đơn giúp mình nhé.`;
        return state;
      }
      if (!result.order) {
        state.response = `Đơn ${orderNumber} không thuộc tài khoản của bạn nên mình không thể hủy giúp được. Mình chỉ hủy được đơn của chính bạn thôi.`;
        return state;
      }
      order = result.order;
    } else {
      const orders = (await ctx.shop("list_my_orders", {})) as OrderRow[];
      state.toolCalls = [{ tool: "list_my_orders" }];
      const pending = orders.filter((o) => o.status === "PENDING");
      if (pending.length === 0) {
        state.response =
          "Bạn không có đơn nào đang chờ xử lý để hủy. Chỉ đơn ở trạng thái chờ xử lý mới hủy được.";
        return state;
      }
      if (pending.length > 1) {
        const list = pending
          .map((o) => `- ${o.order_number}: ${money(o.total_amount)}`)
          .join("\n");
        state.response = `Bạn đang có ${pending.length} đơn chờ xử lý:\n${list}\nBạn muốn hủy đơn nào? Nhắn mã đơn giúp mình nhé.`;
        return state;
      }
      order = pending[0];
    }

    if (order.status !== "PENDING") {
      state.response = `Đơn ${order.order_number} đang ở trạng thái ${order.status} nên không hủy được nữa. Chỉ đơn chờ xử lý (PENDING) mới hủy được.`;
      return state;
    }

    // Đơn giá trị lớn: không hủy trực tiếp, gửi nhân viên duyệt.
    if (order.total_amount >= threshold) {
      state.approvalRequest = {
        type: "CANCEL_LARGE_ORDER",
        orderId: order.id,
        orderNumber: order.order_number,
        total: order.total_amount,
      };
      state.response = `Đơn ${order.order_number} có giá trị lớn (${money(order.total_amount)}, từ ${money(threshold)} trở lên) nên cần nhân viên của shop duyệt trước khi hủy. Mình đã gửi yêu cầu duyệt cho bạn, shop sẽ xử lý và cập nhật trạng thái đơn sớm nhất.`;
      return state;
    }

    state.requiresApproval = true;
    state.pendingAction = {
      type: "CANCEL_ORDER",
      summary: `Hủy đơn ${order.order_number} (${money(order.total_amount)}). Tồn kho sẽ được hoàn lại.`,
      payload: { order_id: order.id, order_number: order.order_number },
    };
    state.response = `Bạn xác nhận hủy đơn ${order.order_number} trị giá ${money(order.total_amount)} chứ? Bấm Xác nhận bên dưới để mình hủy, hoặc Hủy bỏ nếu đổi ý.`;
    return state;
  }

  // ---- Thêm vào giỏ / đặt hàng một sản phẩm ----
  const isCart = state.intent === "CART_ACTION";
  const mentionsCart = /giỏ|gio hang|cart/i.test(state.userMessage);
  const wantsAddToCart = isCart && /thêm|them|add/i.test(state.userMessage);

  // Xem giỏ hàng (không phải thêm món): trả lời thông tin giỏ.
  if (isCart && !wantsAddToCart) {
    const cart = (await ctx.shop("get_cart", {})) as {
      items: { product_name: string; quantity: number; price: number }[];
    };
    state.toolCalls = [{ tool: "get_cart" }];
    if (cart.items.length === 0) {
      state.response = "Giỏ hàng của bạn đang trống. Bạn muốn mình gợi ý sản phẩm nào không?";
      return state;
    }
    const total = cart.items.reduce((s, i) => s + i.price * i.quantity, 0);
    const list = cart.items
      .map((i) => `- ${i.product_name} x${i.quantity} - ${money(i.price * i.quantity)}`)
      .join("\n");
    state.response = `Giỏ hàng của bạn:\n${list}\nTổng tạm tính: ${money(total)}. Bạn nhắn "đặt hàng từ giỏ" nếu muốn mình tạo đơn luôn nhé.`;
    return state;
  }

  if (!ctx.permissions.includes("order.create")) {
    state.response = "Tài khoản của bạn không có quyền đặt hàng nên mình không thực hiện được.";
    return state;
  }

  // Đặt hàng từ giỏ hiện tại.
  if (!isCart && mentionsCart) {
    const cart = (await ctx.shop("get_cart", {})) as {
      items: {
        variant_id: string;
        product_name: string;
        quantity: number;
        price: number;
        stock_quantity: number;
      }[];
    };
    state.toolCalls = [{ tool: "get_cart" }];
    if (cart.items.length === 0) {
      state.response = "Giỏ hàng của bạn đang trống nên chưa đặt đơn được. Bạn chọn sản phẩm trước nhé.";
      return state;
    }
    const outOfStock = cart.items.find((i) => i.stock_quantity < i.quantity);
    if (outOfStock) {
      state.response = `Rất tiếc, ${outOfStock.product_name} trong giỏ đã hết hàng (kho còn ${outOfStock.stock_quantity}, giỏ đang có ${outOfStock.quantity}). Bạn vào trang Giỏ hàng giảm số lượng hoặc xóa món đó rồi đặt lại giúp mình nhé.`;
      return state;
    }
    const total = cart.items.reduce((s, i) => s + i.price * i.quantity, 0);
    const list = cart.items
      .map((i) => `${i.product_name} x${i.quantity}`)
      .join(", ");
    state.requiresApproval = true;
    state.pendingAction = {
      type: "CREATE_ORDER",
      summary: `Đặt hàng từ giỏ: ${list}. Tổng ${money(total)}.`,
      payload: {
        from_cart: true,
        items: cart.items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })),
        total,
      },
    };
    state.response = `Mình sẽ tạo đơn từ giỏ hàng của bạn: ${list}. Tổng ${money(total)}. Bạn bấm Xác nhận bên dưới để đặt hàng nhé.`;
    return state;
  }

  // Mua/thêm một sản phẩm cụ thể.
  const picked = await pickProductVariant(state, ctx);
  if ("error" in picked) {
    state.response = picked.error;
    return state;
  }

  const { product, variant, quantity, note } = picked;
  const total = variant.price * quantity;
  const label = `${product.name} (${variantLabel(variant)}) x${quantity}`;

  state.requiresApproval = true;
  if (wantsAddToCart) {
    state.pendingAction = {
      type: "ADD_TO_CART",
      summary: `Thêm vào giỏ: ${label} - ${money(total)}.`,
      payload: { variant_id: variant.id, quantity },
    };
    state.response = `Bạn xác nhận thêm ${label} vào giỏ chứ? Tổng ${money(total)}.${note}`;
  } else {
    state.pendingAction = {
      type: "CREATE_ORDER",
      summary: `Đặt hàng: ${label} - ${money(total)}.`,
      payload: {
        from_cart: false,
        items: [{ variant_id: variant.id, quantity }],
        total,
      },
    };
    state.response = `Mình sẽ tạo đơn: ${label}, tổng ${money(total)}. Bạn bấm Xác nhận bên dưới để đặt hàng nhé.${note}`;
  }
  return state;
}
