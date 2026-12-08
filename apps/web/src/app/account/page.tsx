// Trang tài khoản: xem thông tin của chính mình (GET /auth/me).
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { api, getStoredUser } from "../../lib/api";

type Me = {
  id: string;
  email: string;
  name: string;
  roles: string[];
  permissions: string[];
};

export default function AccountPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Ưu tiên dữ liệu tươi từ API; nếu API lỗi thì dùng dữ liệu
    // đã lưu lúc đăng nhập để vẫn hiển thị được tên và email.
    api("/auth/me")
      .then((d) => setMe(d.user))
      .catch(() => {
        const stored = getStoredUser();
        if (stored) {
          setMe({
            id: stored.id,
            email: stored.email,
            name: stored.name,
            roles: stored.roles,
            permissions: [],
          });
        }
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="row justify-content-center">
        <div className="col-lg-7">
          <div className="skeleton" style={{ height: 320 }} />
        </div>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="shop-card text-center py-5 px-3 fade-up">
        <div style={{ fontSize: "3.4rem" }} aria-hidden>
          🔐
        </div>
        <h1 className="h5 fw-bold mt-2">Đăng nhập để xem tài khoản</h1>
        <p className="text-muted">Thông tin tài khoản chỉ hiển thị khi bạn đã đăng nhập.</p>
        <Link href="/login" className="btn btn-brand px-4">
          Đăng nhập ngay
        </Link>
      </div>
    );
  }

  return (
    <div className="row justify-content-center fade-up">
      <div className="col-lg-7">
        <h1 className="section-title h3 mb-4">Tài khoản của tôi</h1>
        <div className="shop-card overflow-hidden">
          <div
            className="p-4 text-white d-flex align-items-center gap-3"
            style={{ background: "var(--brand-grad)" }}
          >
            <div
              className="rounded-circle d-grid flex-none"
              style={{
                width: 72,
                height: 72,
                placeItems: "center",
                fontSize: "2rem",
                fontWeight: 800,
                background: "rgba(255,255,255,.2)",
                border: "2px solid rgba(255,255,255,.5)",
              }}
              aria-hidden
            >
              {me.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="h4 fw-bold mb-1 text-truncate">{me.name}</div>
              <div style={{ opacity: 0.85 }}>{me.email}</div>
              <div className="mt-2 d-flex gap-1 flex-wrap">
                {me.roles.map((role) => (
                  <span
                    key={role}
                    className="badge rounded-pill"
                    style={{
                      background: "rgba(255,255,255,.22)",
                      border: "1px solid rgba(255,255,255,.4)",
                    }}
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="p-4">
            {me.permissions.length > 0 && (
              <>
                <h2
                  className="h6 fw-bold text-muted text-uppercase"
                  style={{ letterSpacing: ".06em" }}
                >
                  Quyền của bạn
                </h2>
                <div className="d-flex flex-wrap gap-1 mb-4">
                  {me.permissions.map((permission) => (
                    <span
                      key={permission}
                      className="badge rounded-pill"
                      style={{ background: "rgba(109,40,217,.09)", color: "#6d28d9" }}
                    >
                      {permission}
                    </span>
                  ))}
                </div>
              </>
            )}
            <div className="row g-2">
              <div className="col-sm-4">
                <Link href="/orders" className="btn btn-ghost w-100 py-3">
                  📦 Đơn hàng
                </Link>
              </div>
              <div className="col-sm-4">
                <Link href="/cart" className="btn btn-ghost w-100 py-3">
                  🛒 Giỏ hàng
                </Link>
              </div>
              <div className="col-sm-4">
                <button
                  className="btn btn-ghost w-100 py-3"
                  onClick={() => window.dispatchEvent(new Event("open-chat"))}
                >
                  💬 Chat với AI
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
