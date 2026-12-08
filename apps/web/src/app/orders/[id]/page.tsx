// Trang chi tiết đơn hàng: tiến trình trạng thái, sản phẩm, hủy đơn.
"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";

import { confirmDialog, toast } from "../../../components/Feedback";
import { productVisual } from "../../../components/ProductVisual";
import { api, money } from "../../../lib/api";

type OrderItem = {
  id: string;
  product_name_snapshot: string;
  unit_price_snapshot: number;
  quantity: number;
};

type Order = {
  id: string;
  order_number: string;
  status: string;
  total_amount: number;
  shipping_address: string;
  created_at: string;
  items: OrderItem[];
};

const STEPS = [
  { key: "PENDING", label: "Chờ xử lý", icon: "⏳" },
  { key: "CONFIRMED", label: "Đã xác nhận", icon: "✅" },
  { key: "SHIPPING", label: "Đang giao", icon: "🚚" },
  { key: "DELIVERED", label: "Đã giao", icon: "📦" },
];

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api(`/orders/${id}`)
      .then(setOrder)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  async function cancelOrder() {
    if (!(await confirmDialog("Bạn có chắc muốn hủy đơn này không?"))) return;
    try {
      const updated = await api(`/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ confirm: true }),
      });
      // API hủy đơn chỉ trả về đơn hàng, không kèm items — chỉ cập
      // nhật trạng thái, giữ lại danh sách sản phẩm đang hiển thị.
      setOrder((prev) => (prev ? { ...prev, status: updated.status } : updated));
      toast("Đã hủy đơn hàng.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Hủy đơn thất bại.", "error");
    }
  }

  if (loading) {
    return (
      <div className="d-grid gap-3">
        <div className="skeleton" style={{ height: 150 }} />
        <div className="skeleton" style={{ height: 220 }} />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="shop-card text-center py-5 px-3 fade-up">
        <div style={{ fontSize: "3.4rem" }} aria-hidden>
          😕
        </div>
        <h1 className="h5 fw-bold mt-2">{error || "Không tìm thấy đơn hàng."}</h1>
        <Link href="/orders" className="btn btn-brand px-4 mt-2">
          Về danh sách đơn
        </Link>
      </div>
    );
  }

  const currentStep = STEPS.findIndex((s) => s.key === order.status);
  const cancelled = order.status === "CANCELLED";

  return (
    <div className="row justify-content-center fade-up">
      <div className="col-lg-9">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h1 className="section-title h3 mb-0">Đơn {order.order_number}</h1>
          <span
            className={`badge rounded-pill fs-6 ${
              cancelled
                ? "bg-secondary"
                : order.status === "DELIVERED"
                  ? "bg-success"
                  : "bg-warning text-dark"
            }`}
          >
            {cancelled
              ? "🚫 Đã hủy"
              : `${STEPS[currentStep]?.icon || ""} ${STEPS[currentStep]?.label || order.status}`}
          </span>
        </div>

        <div className="shop-card p-4 mb-3">
          {cancelled ? (
            <div className="alert alert-secondary mb-0">
              Đơn hàng này đã bị hủy. Nếu bạn vẫn muốn mua, hãy đặt lại từ trang chủ nhé.
            </div>
          ) : (
            <div className="order-steps">
              {STEPS.map((step, index) => (
                <div key={step.key} className={`order-step${index <= currentStep ? " done" : ""}`}>
                  <div className="order-step-dot" aria-hidden>
                    {index < currentStep ? "✓" : step.icon}
                  </div>
                  <div className="order-step-label">{step.label}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="row g-3">
          <div className="col-lg-7">
            <div className="shop-card p-4 h-100">
              <h2 className="h5 fw-bold mb-3">Sản phẩm đã đặt</h2>
              <div className="d-grid gap-3">
                {order.items.map((item) => {
                  const visual = productVisual(item.product_name_snapshot);
                  return (
                    <div key={item.id} className="d-flex gap-3 align-items-center">
                      <div
                        className="rounded-4 d-grid flex-none"
                        style={{
                          width: 64,
                          height: 64,
                          background: visual.bg,
                          placeItems: "center",
                          fontSize: "1.9rem",
                        }}
                        aria-hidden
                      >
                        {visual.emoji}
                      </div>
                      <div className="flex-grow-1 min-w-0">
                        <div className="fw-bold text-truncate">{item.product_name_snapshot}</div>
                        <div className="text-muted small">
                          {money(item.unit_price_snapshot)} × {item.quantity}
                        </div>
                      </div>
                      <div className="fw-bold">
                        {money(item.unit_price_snapshot * item.quantity)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="col-lg-5">
            <div className="shop-card p-4 h-100">
              <h2 className="h5 fw-bold mb-3">Thông tin đơn hàng</h2>
              <dl className="row mb-3">
                <dt className="col-5 text-muted fw-semibold">Ngày đặt</dt>
                <dd className="col-7">{new Date(order.created_at).toLocaleString("vi-VN")}</dd>
                <dt className="col-5 text-muted fw-semibold">Địa chỉ giao</dt>
                <dd className="col-7">{order.shipping_address}</dd>
                <dt className="col-5 text-muted fw-semibold">Tổng tiền</dt>
                <dd className="col-7 price-text fs-5">{money(order.total_amount)}</dd>
              </dl>
              <div className="d-flex flex-wrap gap-2">
                <Link href="/orders" className="btn btn-ghost">
                  ← Danh sách đơn
                </Link>
                {order.status === "PENDING" && (
                  <button
                    className="btn btn-outline-danger"
                    style={{ borderRadius: 12 }}
                    onClick={cancelOrder}
                  >
                    Huỷ đơn
                  </button>
                )}
              </div>
              <p className="small text-muted mt-3 mb-0">
                Cần hỗ trợ về đơn này?{" "}
                <button
                  className="btn btn-link btn-sm p-0 align-baseline fw-bold"
                  onClick={() => window.dispatchEvent(new Event("open-chat"))}
                >
                  Hỏi trợ lý AI
                </button>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
