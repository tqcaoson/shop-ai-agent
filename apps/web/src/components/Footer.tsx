// Chân trang của shop: giới thiệu, liên kết nhanh, hỗ trợ, thanh toán.
import Link from "next/link";

export default function Footer() {
  return (
    <footer className="shop-footer">
      <div className="container py-5">
        <div className="row g-4">
          <div className="col-md-4">
            <div className="d-flex align-items-center gap-2 mb-3">
              <span className="shop-logo-mark" aria-hidden>
                🛍️
              </span>
              <span className="fw-bold text-white fs-5">
                Shop<span className="text-grad">AI</span>
              </span>
            </div>
            <p className="small mb-3" style={{ maxWidth: 340 }}>
              Thời trang cơ bản cho mọi ngày, kết hợp trợ lý AI tư vấn sản phẩm, đổi trả và theo dõi
              đơn hàng ngay trong trang.
            </p>
            <div>
              <span className="pay-badge">VISA</span>
              <span className="pay-badge">MASTERCARD</span>
              <span className="pay-badge">MOMO</span>
              <span className="pay-badge">ZALOPAY</span>
              <span className="pay-badge">COD</span>
            </div>
          </div>

          <div className="col-6 col-md-2">
            <h3 className="footer-title">Mua sắm</h3>
            <ul className="list-unstyled small d-grid gap-2">
              <li>
                <Link href="/">Tất cả sản phẩm</Link>
              </li>
              <li>
                <Link href="/?q=áo">Áo</Link>
              </li>
              <li>
                <Link href="/?q=quần">Quần</Link>
              </li>
              <li>
                <Link href="/?q=giày">Giày</Link>
              </li>
              <li>
                <Link href="/cart">Giỏ hàng</Link>
              </li>
            </ul>
          </div>

          <div className="col-6 col-md-3">
            <h3 className="footer-title">Hỗ trợ khách hàng</h3>
            <ul className="list-unstyled small d-grid gap-2">
              <li>
                <Link href="/chat">Chat với trợ lý AI</Link>
              </li>
              <li>
                <Link href="/orders">Theo dõi đơn hàng</Link>
              </li>
              <li>
                <Link href="/account">Tài khoản của tôi</Link>
              </li>
              <li>Đổi trả trong 7 ngày</li>
              <li>Bảo hành theo sản phẩm</li>
            </ul>
          </div>

          <div className="col-md-3">
            <h3 className="footer-title">Liên hệ</h3>
            <ul className="list-unstyled small d-grid gap-2">
              <li>📍 Hà Nội, Việt Nam</li>
              <li>📞 1900 0000 (8:00 - 21:00)</li>
              <li>✉️ hotro@shopai.local</li>
              <li>🚚 Phí ship nội thành 20.000 VND, tỉnh khác 30.000 VND</li>
            </ul>
          </div>
        </div>

        <hr className="border-secondary opacity-25 my-4" />
        <div className="d-flex flex-wrap justify-content-between gap-2 small">
          <span>© {new Date().getFullYear()} Shop AI Agent. Mọi quyền được bảo lưu.</span>
          <span>Bản demo MVP — thanh toán giả lập, không thu tiền thật.</span>
        </div>
      </div>
    </footer>
  );
}
