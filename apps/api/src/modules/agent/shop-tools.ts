// Các hàm "shop tool" mà Agent gọi để lấy dữ liệu nghiệp vụ.
//
// Đây là ranh giới quan trọng: Agent (và LLM bên trong nó) chỉ gọi
// các hàm này, không bao giờ tự truy vấn database. Dữ liệu realtime
// như giá, tồn kho, đơn hàng luôn lấy từ Shop Backend, không lấy
// từ Vector DB.
//
// Tool ở đây chỉ ĐỌC để Agent đề xuất hành động. Hành động ghi
// (đặt đơn, hủy đơn, thêm vào giỏ) chỉ chạy sau khi người dùng bấm
// xác nhận, qua endpoint riêng có kiểm tra lại toàn bộ điều kiện.
import { db } from "../../../../../packages/database/src/db";
import { normalizeSearchText, productWithVariants } from "../products/products.service";
import { getCart } from "../cart/cart.service";

/**
 * Các từ bỏ qua khi tách từ khóa từ câu hỏi tự nhiên.
 * Ví dụ: "áo thun giá bao nhiêu" chỉ còn từ khóa "áo", "thun".
 */
const STOPWORDS = new Set([
  "gia",
  "bao",
  "nhieu",
  "the",
  "nao",
  "cho",
  "minh",
  "xem",
  "co",
  "khong",
  "la",
  "gi",
  "cua",
  "toi",
  "ban",
  "san",
  "pham",
  "con",
  "hang",
  "mua",
  "dat",
  "don",
  "them",
  "vao",
  "gio",
  "size",
]);

/**
 * Tìm sản phẩm theo câu hỏi tự nhiên, kèm biến thể + tồn kho để Agent
 * đề xuất đặt hàng đúng giá và biết còn hàng hay không.
 * Sản phẩm khớp nhiều từ khóa hơn thì xếp trước.
 */
export function searchProductsByQuestion(question: string) {
  const rows = db.prepare("SELECT * FROM products WHERE status='ACTIVE'").all() as Record<
    string,
    unknown
  >[];

  const keywords = normalizeSearchText(question)
    .split(/\s+/)
    .filter((word) => word && !STOPWORDS.has(word) && !/^\d+$/.test(word));

  if (keywords.length === 0) {
    return rows.slice(0, 10).map(productWithVariants);
  }

  return rows
    .map((product) => {
      const haystack = normalizeSearchText(`${product.name} ${product.description}`);
      const score = keywords.filter((word) => haystack.includes(word)).length;
      return { product, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((x) => productWithVariants(x.product));
}

/**
 * Chạy một shop tool cho Agent.
 * - search_products: tìm sản phẩm kèm biến thể/tồn kho.
 * - list_my_orders: đơn của chính người dùng đang chat.
 * - get_order_by_number: tra một đơn theo mã; chỉ trả chi tiết khi
 *   đơn thuộc về người dùng hoặc người dùng là quản trị (isStaff),
 *   ngược lại chỉ báo "không phải của bạn" mà không lộ thông tin đơn.
 * - get_cart: giỏ hàng hiện tại kèm tồn kho từng món.
 */
export async function shop(
  tool: string,
  args: Record<string, unknown>,
  userId: string,
  isStaff = false,
): Promise<unknown> {
  if (tool === "search_products") {
    return searchProductsByQuestion(String((args as { q?: string }).q || ""));
  }

  if (tool === "list_my_orders") {
    return db.prepare("SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC").all(userId);
  }

  if (tool === "get_order_by_number") {
    const orderNumber = String((args as { order_number?: string }).order_number || "");
    const order = db
      .prepare("SELECT * FROM orders WHERE order_number=?")
      .get(orderNumber) as Record<string, unknown> | undefined;

    if (!order) {
      return { found: false, is_mine: false, order: null };
    }

    const isMine = order.user_id === userId;
    if (!isMine && !isStaff) {
      // Không trả chi tiết đơn của người khác, chỉ báo không có quyền.
      return { found: true, is_mine: false, order: null };
    }

    return { found: true, is_mine: isMine, order };
  }

  if (tool === "get_cart") {
    const cart = getCart(userId);
    const items = cart.items.map((item) => {
      const variant = db
        .prepare("SELECT stock_quantity FROM product_variants WHERE id=?")
        .get(item.variant_id) as { stock_quantity: number } | undefined;
      return { ...item, stock_quantity: variant?.stock_quantity ?? 0 };
    });
    return { id: cart.id, items };
  }

  return [];
}
