// Trang đơn hàng của tôi: liệt kê đơn, xem chi tiết, huỷ đơn chờ xử lý.
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { confirmDialog, toast } from "../../components/Feedback";
import Reveal from "../../components/Reveal";
import { api, getToken, money } from "../../lib/api";

const STATUS_BADGE: Record<string, string> = {
  PENDING: "bg-warning text-dark",
  CONFIRMED: "bg-info text-dark",
  SHIPPING: "bg-primary",
  DELIVERED: "bg-success",
  CANCELLED: "bg-secondary",
};

const STATUS_TEXT: Record<string, string> = {
  PENDING: "Chờ xử lý",
  CONFIRMED: "Đã xác nhận",
  SHIPPING: "Đang giao",
  DELIVERED: "Đã giao",
  CANCELLED: "Đã hủy",
};

const STATUS_ICON: Record<string, string> = {
  PENDING: "⏳",
  CONFIRMED: "✅",
  SHIPPING: "🚚",
  DELIVERED: "📦",
  CANCELLED: "🚫",
};

export default function Orders() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(true);

  const load = () => {
    setLoggedIn(!!getToken());
    api("/orders")
      .then(setOrders)
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const cancelOrder = async (orderId: string) => {
    if (!(await confirmDialog("Bạn có chắc muốn hủy đơn này không?"))) return;
    try {
      await api(`/orders/${orderId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ confirm: true }),
      });
      toast("Đã hủy đơn hàng.");
      load();
    } catch (e: any) {
      toast(e.message || "Hủy đơn thất bại.", "error");
    }
  };

  if (loading) {
    return (
      <div className="d-grid gap-3">
        <div className="skeleton" style={{ height: 110 }} />
        <div className="skeleton" style={{ height: 110 }} />
      </div>
    );
  }

  return (
    <div className="fade-up">
      <h1 className="section-title h3 mb-4">Đơn hàng của tôi</h1>

      {orders.length === 0 ? (
        loggedIn ? (
          <div className="shop-card text-center py-5 px-3">
            <div style={{ fontSize: "3.4rem" }} aria-hidden>
              📦
            </div>
            <h2 className="h5 fw-bold mt-2">Chưa có đơn hàng nào</h2>
            <p className="text-muted">Đơn hàng bạn đặt sẽ xuất hiện tại đây.</p>
            <Link href="/" className="btn btn-accent px-4">
              🛍️ Mua sắm ngay
            </Link>
          </div>
        ) : (
          <div className="shop-card text-center py-5 px-3">
            <div style={{ fontSize: "3.4rem" }} aria-hidden>
              🔐
            </div>
            <h2 className="h5 fw-bold mt-2">Đăng nhập để xem đơn hàng</h2>
            <p className="text-muted">Đơn hàng được lưu theo tài khoản của bạn.</p>
            <Link href="/login" className="btn btn-brand px-4">
              Đăng nhập ngay
            </Link>
          </div>
        )
      ) : (
        <div className="d-grid gap-3">
          {orders.map((o, index) => (
            <Reveal key={o.id} delay={index * 60}>
              <div className="shop-card p-3 p-lg-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                  <div className="d-flex align-items-center gap-3">
                    <div
                      className="rounded-4 d-grid"
                      style={{
                        width: 56,
                        height: 56,
                        placeItems: "center",
                        fontSize: "1.6rem",
                        background: "rgba(109,40,217,.09)",
                      }}
                      aria-hidden
                    >
                      {STATUS_ICON[o.status] || "📦"}
                    </div>
                    <div>
                      <div className="d-flex align-items-center gap-2 flex-wrap">
                        <span className="fw-bold">{o.order_number}</span>
                        <span
                          className={`badge rounded-pill ${STATUS_BADGE[o.status] || "bg-secondary"}`}
                        >
                          {STATUS_TEXT[o.status] || o.status}
                        </span>
                      </div>
                      <div className="text-muted small">
                        📍 {o.shipping_address}
                        {o.created_at && ` · ${new Date(o.created_at).toLocaleDateString("vi-VN")}`}
                      </div>
                    </div>
                  </div>
                  <div className="d-flex align-items-center gap-3 flex-wrap">
                    <span className="price-text fs-5">{money(o.total_amount)}</span>
                    <Link href={`/orders/${o.id}`} className="btn btn-ghost btn-sm">
                      Xem chi tiết
                    </Link>
                    {o.status === "PENDING" && (
                      <button
                        className="btn btn-outline-danger btn-sm"
                        style={{ borderRadius: 12 }}
                        onClick={() => cancelOrder(o.id)}
                      >
                        Huỷ đơn
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}
