// Trích xuất thông tin hành động từ câu chat tự nhiên và nhận diện
// yêu cầu ngoài quyền (xem/hủy đơn của người khác, thao tác quản trị).
//
// Đây chỉ là lớp nhận diện bằng luật để Agent phản hồi đúng hướng.
// Việc chặn thật luôn nằm ở backend: kiểm tra quyền, sở hữu đơn,
// trạng thái và tồn kho trước khi thực thi bất kỳ hành động ghi nào.

/** Chuẩn hoá về chữ thường không dấu để khớp mẫu câu. */
export function normalizeMessage(message: string): string {
  return (
    " " +
    message
      .toLowerCase()
      .normalize("NFD")
      .replace(/đ/g, "d") // "đ" không tách dấu được bằng NFD, phải đổi tay
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9\s]/g, " ") +
    " "
  );
}

/** Lấy mã đơn dạng DH-20261208-AB12 trong câu, nếu có. */
export function extractOrderNumber(message: string): string | null {
  const match = message.toUpperCase().match(/DH-\d{8}-[A-Z0-9]{4}/);
  return match ? match[0] : null;
}

/**
 * Lấy số lượng người dùng muốn mua: "2 cái", "x3", "số lượng 2".
 * Không nói rõ thì mặc định 1, tối đa 100 để tránh đặt nhầm số khổng lồ.
 */
export function extractQuantity(message: string): number {
  const m = normalizeMessage(message);
  const patterns = [
    /so luong\s*(\d+)/,
    /(\d+)\s*(cai|chiec|doi|bo|san pham|sp)\b/,
    /\bx\s*(\d+)\b/,
    /\b(\d+)\s*x\b/,
  ];
  for (const pattern of patterns) {
    const match = m.match(pattern);
    if (match) {
      const quantity = Number(match[1]);
      if (quantity > 0) return Math.min(quantity, 100);
    }
  }
  return 1;
}

/** Lấy size người dùng nhắc tới: "size M", "cỡ 42". */
export function extractSize(message: string): string | null {
  const match = normalizeMessage(message).match(/\b(?:size|co)\s*([a-z0-9]{1,3})\b/);
  return match ? match[1].toUpperCase() : null;
}

export type BlockedReason = "OTHER_USER" | "ADMIN_ACTION" | null;

/**
 * Nhận diện yêu cầu ngoài phạm vi hỗ trợ của chat:
 * - OTHER_USER: xem/đặt/hủy đơn của người khác, thao tác trên tài
 *   khoản người khác.
 * - ADMIN_ACTION: thao tác quản trị (xóa sản phẩm, sửa giá, xem doanh
 *   thu, danh sách người dùng, cấp quyền...). Chat không làm các việc
 *   này; khách thường thì ngoài quyền, quản trị thì vào trang /admin.
 */
export function detectBlockedReason(message: string): BlockedReason {
  const m = normalizeMessage(message);
  // Khớp trọn cụm từ (có khoảng trắng hai đầu): tránh "doi gia" (đổi giá)
  // khớp nhầm vào "doi giay" (đôi giày).
  const has = (...phrases: string[]) => phrases.some((p) => m.includes(` ${p} `));

  if (
    has(
      "cua nguoi khac",
      "nguoi khac",
      "tai khoan khac",
      "cua admin",
      "cua khach khac",
      "cho nguoi khac",
      "thay nguoi khac",
    )
  ) {
    return "OTHER_USER";
  }

  if (
    has(
      "xoa san pham",
      "sua gia",
      "doi gia",
      "tang gia",
      "doanh thu",
      "danh sach nguoi dung",
      "danh sach khach hang",
      "cap quyen",
      "xoa tai khoan",
      "tat ca don hang cua shop",
      "toan bo don hang",
      "xem het don",
      "thong ke doanh",
    )
  ) {
    return "ADMIN_ACTION";
  }

  return null;
}
