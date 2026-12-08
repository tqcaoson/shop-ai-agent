// Trang đăng nhập / đăng ký: panel thương hiệu + form, có nút điền
// nhanh tài khoản mẫu cho bản demo.
//
// Đăng nhập xong thì lưu token + user (để Header hiển thị tên và ẩn
// nút Đăng nhập), rồi chuyển về trang chủ. Header tự cập nhật qua
// sự kiện "auth-changed", không cần tải lại trang.
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { toast } from "../../components/Feedback";
import { api, notifyCartChanged, saveAuth } from "../../lib/api";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("customer@shop.local");
  const [password, setPassword] = useState("Customer123!");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      setError("");
      const data = await api(mode === "login" ? "/auth/login" : "/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password, name: name || "Khách" }),
      });

      saveAuth(data.token, data.user);
      notifyCartChanged();
      toast(`Xin chào ${data.user.name}! 👋`);
      router.push("/");
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPassword: string) => {
    setMode("login");
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
  };

  return (
    <div className="row justify-content-center fade-up">
      <div className="col-lg-9">
        <div className="shop-card overflow-hidden">
          <div className="row g-0">
            <div
              className="col-md-5 d-none d-md-flex flex-column justify-content-center text-white p-4 p-lg-5 position-relative overflow-hidden"
              style={{ background: "var(--brand-grad)" }}
            >
              <span
                className="hero-emoji-float"
                style={{ right: "12%", top: "10%", fontSize: "3rem" }}
                aria-hidden
              >
                🛍️
              </span>
              <span
                className="hero-emoji-float"
                style={{ right: "26%", bottom: "12%", fontSize: "2.4rem", animationDelay: "1.4s" }}
                aria-hidden
              >
                🤖
              </span>
              <div className="position-relative" style={{ zIndex: 1 }}>
                <div className="fs-3 fw-bold lh-sm mb-3">
                  Chào mừng đến
                  <br />
                  ShopAI
                </div>
                <ul className="list-unstyled d-grid gap-2 mb-0" style={{ opacity: 0.92 }}>
                  <li>🔄 Đổi trả trong 7 ngày</li>
                  <li>🚚 Miễn phí ship đơn từ 500.000 VND</li>
                  <li>💬 Trợ lý AI tư vấn 24/7</li>
                  <li>📦 Theo dõi đơn hàng dễ dàng</li>
                </ul>
              </div>
            </div>

            <div className="col-md-7 p-4 p-lg-5">
              <h1 className="h4 fw-bold mb-1">{mode === "login" ? "Đăng nhập" : "Đăng ký"}</h1>
              <p className="text-muted mb-4">
                {mode === "login"
                  ? "Đăng nhập để mua sắm và theo dõi đơn hàng."
                  : "Tạo tài khoản để bắt đầu mua sắm."}
              </p>

              {error && (
                <div className="alert alert-danger rounded-4" role="alert">
                  ⚠️ {error}
                </div>
              )}

              {mode === "register" && (
                <div className="mb-3">
                  <label className="form-label fw-semibold" htmlFor="name">
                    Họ tên
                  </label>
                  <input
                    id="name"
                    className="form-control form-control-lg"
                    style={{ borderRadius: 12, fontSize: "1rem" }}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Họ tên"
                  />
                </div>
              )}

              <div className="mb-3">
                <label className="form-label fw-semibold" htmlFor="email">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  className="form-control form-control-lg"
                  style={{ borderRadius: 12, fontSize: "1rem" }}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email"
                />
              </div>

              <div className="mb-4">
                <label className="form-label fw-semibold" htmlFor="password">
                  Mật khẩu
                </label>
                <input
                  id="password"
                  type="password"
                  className="form-control form-control-lg"
                  style={{ borderRadius: 12, fontSize: "1rem" }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mật khẩu"
                  onKeyDown={(e) => e.key === "Enter" && submit()}
                />
              </div>

              <button className="btn btn-brand btn-lg w-100 mb-2" onClick={submit} disabled={busy}>
                {busy ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" role="status" />
                    Đang xử lý...
                  </>
                ) : mode === "login" ? (
                  "Đăng nhập"
                ) : (
                  "Đăng ký"
                )}
              </button>

              <button
                className="btn btn-link w-100 text-decoration-none fw-semibold"
                onClick={() => setMode(mode === "login" ? "register" : "login")}
              >
                {mode === "login" ? "Chưa có tài khoản? Đăng ký" : "Đã có tài khoản? Đăng nhập"}
              </button>

              <div
                className="rounded-4 p-3 mt-3 small"
                style={{ background: "#fff7ed", border: "1px solid #fed7aa", color: "#9a3412" }}
              >
                <div className="fw-bold mb-2">🧪 Tài khoản mẫu (bấm để điền nhanh)</div>
                <div className="d-flex flex-wrap gap-2">
                  <button
                    className="btn btn-sm btn-light border fw-semibold"
                    onClick={() => fillDemo("customer@shop.local", "Customer123!")}
                  >
                    👤 Khách hàng
                  </button>
                  <button
                    className="btn btn-sm btn-light border fw-semibold"
                    onClick={() => fillDemo("staff@shop.local", "Staff123!")}
                  >
                    🧑‍💼 Nhân viên
                  </button>
                  <button
                    className="btn btn-sm btn-light border fw-semibold"
                    onClick={() => fillDemo("admin@shop.local", "Admin123!")}
                  >
                    👑 Admin
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
