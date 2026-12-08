// Phân loại ý định (intent) của tin nhắn người dùng.
// Khớp theo TỪ (tách từ), không khớp chuỗi con: "nào" chứa "ao" nhưng
// không phải từ "ao", "đổi trả" không được phân loại thành PRODUCT
// chỉ vì chữ "trả" nằm trong tên sản phẩm.
// Lưu ý: intent KHÔNG quyết định authorization — backend kiểm tra
// quyền độc lập trước mỗi tool.
import type { Intent } from "../../../shared-types/src/index.js";
import { detectBlockedReason, normalizeMessage } from "./action-parse.js";

export function classifyIntent(message: string): Intent {
  const m = normalizeMessage(message);
  const tokens = new Set(m.trim().split(/\s+/));
  // Khớp trọn cụm từ để "doi gia" không khớp nhầm "doi giay" (đôi giày).
  const hasPhrase = (p: string) => m.includes(` ${p} `);
  const hasToken = (...words: string[]) => words.some((w) => tokens.has(w));

  // Ngoài quyền / của người khác: chặn trước mọi ý định khác, ví dụ
  // "xem đơn của người khác", "xóa sản phẩm giúp tôi".
  if (detectBlockedReason(message)) return "BLOCKED_ACTION";

  // Hủy đơn phải kiểm tra trước ORDER_QUERY vì "hủy đơn hàng" cũng
  // chứa cụm "don hang".
  if (hasPhrase("huy don") || hasPhrase("huy order") || hasToken("cancel")) return "CANCEL_ORDER";

  // Câu hỏi chính sách kiểm tra trước mua hàng: "chính sách đặt hàng",
  // "phí ship khi đặt hàng" là câu hỏi kiến thức, không phải đặt đơn.
  if (
    hasPhrase("doi tra") ||
    hasPhrase("bao hanh") ||
    hasPhrase("chinh sach") ||
    hasPhrase("phi ship") ||
    hasPhrase("van chuyen") ||
    hasToken("ship")
  )
    return "KNOWLEDGE_QUERY";

  if (
    hasPhrase("dat hang") ||
    hasPhrase("dat don") ||
    hasPhrase("len don") ||
    hasPhrase("thanh toan") ||
    hasPhrase("tao don") ||
    hasToken("checkout", "mua")
  )
    return "PURCHASE_ACTION";

  if (
    hasPhrase("gio hang") ||
    hasPhrase("vao gio") ||
    (hasToken("them") && hasToken("gio")) ||
    hasToken("cart")
  )
    return "CART_ACTION";

  if (
    hasPhrase("don hang") ||
    hasPhrase("ma don") ||
    hasPhrase("xem don") ||
    hasPhrase("don cua toi") ||
    hasToken("order")
  )
    return "ORDER_QUERY";

  if (
    hasToken(
      "gia",
      "ton",
      "kho",
      "san",
      "pham",
      "ao",
      "quan",
      "giay",
      "tui",
      "mu",
      "thun",
      "jeans",
      "sneaker",
      "hoodie",
      "canvas",
      "kaki",
      "linen",
      "cotton",
    )
  )
    return "PRODUCT_QUERY";
  return "UNKNOWN";
}
