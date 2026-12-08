// Trang giỏ hàng: sửa số lượng, xóa món, xem tạm tính và đặt hàng.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { toast } from "../../components/Feedback";
import { productVisual } from "../../components/ProductVisual";
import { api, getToken, money, notifyCartChanged } from "../../lib/api";

export default function Cart() {
  const router = useRouter();
  const [cart, setCart] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [address, setAddress] = useState("Hà Nội");
  const [checkingOut, setCheckingOut] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = () => {
    api("/cart")
      .then(setCart)
      .catch(() => setCart(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const subtotal = cart?.items?.reduce((s: number, i: any) => s + i.price * i.quantity, 0) || 0;
  // Chính sách của shop: miễn phí ship cho đơn từ 500.000 VND,
  // còn lại tạm tính phí nội thành 20.000 VND.
  const shipping = subtotal === 0 || subtotal >= 500000 ? 0 : 20000;
  const total = subtotal + shipping;

  const updateQuantity = async (item: any, quantity: number) => {
    if (updatingId) return;
    setUpdatingId(item.id);
    try {
      const updated = await api(`/cart/items/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      });
      setCart(updated);
      notifyCartChanged();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setUpdatingId(null);
    }
  };

  const removeItem = async (item: any) => {
    if (updatingId) return;
    setUpdatingId(item.id);
    try {
      const updated = await api(`/cart/items/${item.id}`, { method: "DELETE" });
      setCart(updated);
      notifyCartChanged();
      toast(`Đã xóa "${item.product_name}" khỏi giỏ`, "info");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setUpdatingId(null);
    }
  };

  const checkout = async () => {
    if (checkingOut) return;
    setCheckingOut(true);
    try {
      const d = await api("/orders", {
        method: "POST",
        headers: { "X-Idempotency-Key": `web-${Date.now()}` },
        body: JSON.stringify({ shipping_address: address, use_cart: true, confirm: true }),
      });
      notifyCartChanged();
      toast(`Đặt hàng thành công! Mã đơn: ${d.order.order_number} 🎉`);
      router.push("/orders");
    } catch (e: any) {
      toast(e.message, "error");
      setCheckingOut(false);
    }
  };

  if (loading) {
    return (
      <div className="row g-4">
        <div className="col-lg-8">
          <div className="skeleton mb-3" style={{ height: 120 }} />
          <div className="skeleton" style={{ height: 120 }} />
        </div>
        <div className="col-lg-4">
          <div className="skeleton" style={{ height: 280 }} />
        </div>
      </div>
    );
  }

  if (!cart || !getToken()) {
    return (
      <div className="shop-card text-center py-5 px-3 fade-up">
        <div style={{ fontSize: "3.4rem" }} aria-hidden>
          🔐
        </div>
        <h1 className="h5 fw-bold mt-2">Đăng nhập để xem giỏ hàng</h1>
        <p className="text-muted">Giỏ hàng được lưu theo tài khoản của bạn.</p>
        <Link href="/login" className="btn btn-brand px-4">
          Đăng nhập ngay
        </Link>
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="shop-card text-center py-5 px-3 fade-up">
        <div style={{ fontSize: "3.4rem" }} aria-hidden>
          🛒
        </div>
        <h1 className="h5 fw-bold mt-2">Giỏ hàng đang trống</h1>
        <p className="text-muted">Hãy chọn vài món ưng ý rồi quay lại đây nhé.</p>
        <Link href="/" className="btn btn-accent px-4">
          🛍️ Tiếp tục mua sắm
        </Link>
      </div>
    );
  }

  return (
    <div className="fade-up">
      <h1 className="section-title h3 mb-4">
        Giỏ hàng{" "}
        <span className="text-muted fs-6 fw-semibold">
          ({cart.items.reduce((s: number, i: any) => s + i.quantity, 0)} sản phẩm)
        </span>
      </h1>

      <div className="row g-4 align-items-start">
        <div className="col-lg-8 d-grid gap-3">
          {cart.items.map((item: any) => {
            const visual = productVisual(item.product_name);
            return (
              <div key={item.id} className="shop-card p-3">
                <div className="d-flex gap-3 align-items-center">
                  <div
                    className="rounded-4 d-grid flex-none"
                    style={{
                      width: 84,
                      height: 84,
                      background: visual.bg,
                      placeItems: "center",
                      fontSize: "2.4rem",
                    }}
                    aria-hidden
                  >
                    {visual.emoji}
                  </div>
                  <div className="flex-grow-1 min-w-0">
                    <div className="fw-bold text-truncate">{item.product_name}</div>
                    <div className="text-muted small">SKU: {item.sku}</div>
                    <div className="price-text mt-1">{money(item.price)}</div>
                  </div>
                  <div className="text-end">
                    <div className="qty-stepper mb-2">
                      <button
                        onClick={() => updateQuantity(item, item.quantity - 1)}
                        disabled={updatingId === item.id}
                        aria-label="Giảm số lượng"
                      >
                        −
                      </button>
                      <span className="qty-value">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item, item.quantity + 1)}
                        disabled={updatingId === item.id}
                        aria-label="Tăng số lượng"
                      >
                        +
                      </button>
                    </div>
                    <div className="fw-bold">{money(item.price * item.quantity)}</div>
                    <button
                      className="btn btn-link btn-sm text-danger p-0"
                      onClick={() => removeItem(item)}
                      disabled={updatingId === item.id}
                    >
                      🗑️ Xóa
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          <Link href="/" className="fw-semibold text-decoration-none">
            ← Tiếp tục mua sắm
          </Link>
        </div>

        <div className="col-lg-4">
          <div className="shop-card p-4" style={{ position: "sticky", top: 96 }}>
            <h2 className="h5 fw-bold mb-3">Tóm tắt đơn hàng</h2>
            <div className="d-flex justify-content-between mb-2">
              <span className="text-muted">Tạm tính</span>
              <span className="fw-semibold">{money(subtotal)}</span>
            </div>
            <div className="d-flex justify-content-between mb-2">
              <span className="text-muted">Phí vận chuyển</span>
              <span className="fw-semibold">
                {shipping === 0 ? <span className="text-success">Miễn phí</span> : money(shipping)}
              </span>
            </div>
            {shipping > 0 && (
              <div className="small text-muted mb-2">
                Mua thêm {money(500000 - subtotal)} để được miễn phí vận chuyển 🎁
              </div>
            )}
            <hr />
            <div className="d-flex justify-content-between align-items-center mb-3">
              <span className="fw-bold">Tổng cộng</span>
              <span className="price-text fs-4">{money(total)}</span>
            </div>

            <label className="form-label fw-semibold" htmlFor="address">
              📍 Địa chỉ giao hàng
            </label>
            <input
              id="address"
              className="form-control mb-3"
              style={{ borderRadius: 12 }}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Địa chỉ giao hàng"
            />

            <button
              className="btn btn-accent btn-lg w-100"
              onClick={checkout}
              disabled={checkingOut || !address.trim()}
            >
              {checkingOut ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" role="status" />
                  Đang đặt hàng...
                </>
              ) : (
                "✅ Đặt hàng"
              )}
            </button>
            <p className="small text-muted text-center mt-2 mb-0">
              Thanh toán giả lập, không thu tiền thật.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
