// Trang chi tiết sản phẩm: ảnh minh họa, chọn biến thể + số lượng,
// thêm vào giỏ hoặc mua ngay.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";

import { toast } from "../../../components/Feedback";
import { productVisual } from "../../../components/ProductVisual";
import { api, money, notifyCartChanged } from "../../../lib/api";

/** Biến thể lưu attributes dạng JSON, ví dụ {"size":"S"} -> "Size S". */
function variantLabel(variant: any): string {
  try {
    const attrs = JSON.parse(variant.attributes || "{}");
    const parts = Object.entries(attrs).map(
      ([key, value]) => `${key.charAt(0).toUpperCase() + key.slice(1)} ${value}`,
    );
    return parts.length > 0 ? parts.join(" · ") : variant.sku;
  } catch {
    return variant.sku;
  }
}

export default function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [p, setP] = useState<any>(null);
  const [notFound, setNotFound] = useState(false);
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api(`/products/${id}`)
      .then((d) => {
        setP(d);
        const firstInStock = d.variants?.find((v: any) => v.stock_quantity > 0);
        setVariantId((firstInStock || d.variants?.[0])?.id || "");
      })
      .catch(() => setNotFound(true));
  }, [id]);

  if (notFound) {
    return (
      <div className="shop-card text-center py-5 px-3 fade-up">
        <div style={{ fontSize: "3.4rem" }} aria-hidden>
          😕
        </div>
        <h1 className="h5 fw-bold mt-2">Không tìm thấy sản phẩm</h1>
        <p className="text-muted">Sản phẩm có thể đã ngừng bán hoặc đường dẫn không đúng.</p>
        <Link href="/" className="btn btn-brand px-4">
          Về trang chủ
        </Link>
      </div>
    );
  }

  if (!p) {
    return (
      <div className="row g-4">
        <div className="col-md-6">
          <div className="skeleton" style={{ aspectRatio: "1/1" }} />
        </div>
        <div className="col-md-6">
          <div className="skeleton mb-3" style={{ height: 36, width: "70%" }} />
          <div className="skeleton mb-3" style={{ height: 20, width: "40%" }} />
          <div className="skeleton mb-3" style={{ height: 90 }} />
          <div className="skeleton" style={{ height: 52 }} />
        </div>
      </div>
    );
  }

  const variant = p.variants?.find((v: any) => v.id === variantId);
  const visual = productVisual(p.name);
  const outOfStock = !variant || variant.stock_quantity <= 0;

  const addToCart = async (goToCart: boolean) => {
    if (!variantId || busy) return;
    setBusy(true);
    try {
      await api("/cart/items", {
        method: "POST",
        body: JSON.stringify({ variant_id: variantId, quantity }),
      });
      notifyCartChanged();
      toast(`Đã thêm ${quantity} × "${p.name}" vào giỏ hàng 🛒`);
      if (goToCart) router.push("/cart");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fade-up">
      <nav aria-label="breadcrumb" className="mb-3">
        <ol className="breadcrumb small mb-0">
          <li className="breadcrumb-item">
            <Link href="/">Trang chủ</Link>
          </li>
          <li className="breadcrumb-item active" aria-current="page">
            {p.name}
          </li>
        </ol>
      </nav>

      <div className="shop-card p-3 p-lg-4">
        <div className="row g-4">
          <div className="col-md-6">
            <div className="product-visual product-visual-lg" style={{ background: visual.bg }}>
              <span className={`pv-badge${outOfStock ? " out" : ""}`}>
                {outOfStock ? "Hết hàng" : "Còn hàng"}
              </span>
              <span className="pv-emoji" aria-hidden>
                {visual.emoji}
              </span>
            </div>
            <div className="row g-2 mt-2 text-center small text-muted">
              <div className="col-4">
                <div className="feature-tile py-2 px-1">🔄 Đổi trả 7 ngày</div>
              </div>
              <div className="col-4">
                <div className="feature-tile py-2 px-1">🚚 Ship 20k - 30k</div>
              </div>
              <div className="col-4">
                <div className="feature-tile py-2 px-1">🛡️ Bảo hành rõ ràng</div>
              </div>
            </div>
          </div>

          <div className="col-md-6">
            <h1 className="h3 fw-bold mb-2">{p.name}</h1>
            <div className="d-flex align-items-center gap-2 small text-muted mb-3">
              <span
                className="stock-dot"
                style={{ background: outOfStock ? "#dc2626" : "#16a34a" }}
              />
              {outOfStock
                ? "Biến thể này tạm hết hàng"
                : `Còn ${variant.stock_quantity} sản phẩm trong kho`}
              {variant?.sku && <span>· SKU: {variant.sku}</span>}
            </div>

            <div
              className="rounded-4 p-3 mb-3"
              style={{ background: "linear-gradient(120deg,#fff7ed,#fff1f2)" }}
            >
              <span className="price-text fs-2">{money(variant?.price ?? p.price)}</span>
              <div className="small text-muted">Miễn phí vận chuyển cho đơn từ 500.000 VND</div>
            </div>

            <p className="text-muted">{p.description}</p>

            {p.variants?.length > 0 && (
              <div className="mb-3">
                <div className="fw-bold mb-2">
                  Lựa chọn{variant ? `: ${variantLabel(variant)}` : ""}
                </div>
                <div className="d-flex flex-wrap gap-2">
                  {p.variants.map((v: any) => (
                    <button
                      key={v.id}
                      className={`variant-chip${v.id === variantId ? " active" : ""}`}
                      onClick={() => {
                        setVariantId(v.id);
                        setQuantity(1);
                      }}
                      disabled={v.stock_quantity <= 0}
                      title={v.stock_quantity <= 0 ? "Hết hàng" : `Còn ${v.stock_quantity}`}
                    >
                      {variantLabel(v)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="d-flex flex-wrap align-items-center gap-3 mb-4">
              <span className="fw-bold">Số lượng</span>
              <div className="qty-stepper">
                <button
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  aria-label="Giảm số lượng"
                >
                  −
                </button>
                <span className="qty-value">{quantity}</span>
                <button
                  onClick={() => setQuantity((q) => Math.min(variant?.stock_quantity || 1, q + 1))}
                  disabled={outOfStock || quantity >= (variant?.stock_quantity || 0)}
                  aria-label="Tăng số lượng"
                >
                  +
                </button>
              </div>
              {variant && !outOfStock && (
                <span className="text-muted small">
                  Tạm tính: {money(variant.price * quantity)}
                </span>
              )}
            </div>

            <div className="d-flex flex-wrap gap-2">
              <button
                className="btn btn-ghost btn-lg px-4 flex-grow-1"
                onClick={() => addToCart(false)}
                disabled={outOfStock || busy}
              >
                🛒 Thêm vào giỏ
              </button>
              <button
                className="btn btn-accent btn-lg px-4 flex-grow-1"
                onClick={() => addToCart(true)}
                disabled={outOfStock || busy}
              >
                {busy ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" role="status" />
                    Đang xử lý...
                  </>
                ) : (
                  "⚡ Mua ngay"
                )}
              </button>
            </div>

            <p className="small text-muted mt-3 mb-0">
              Chưa chắc về size hoặc chất liệu?{" "}
              <button
                className="btn btn-link btn-sm p-0 align-baseline fw-bold"
                onClick={() => window.dispatchEvent(new Event("open-chat"))}
              >
                Hỏi trợ lý AI
              </button>{" "}
              để được tư vấn ngay.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
