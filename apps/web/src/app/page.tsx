// Trang chủ của shop: hero, danh mục, lưới sản phẩm, cam kết dịch vụ.
// Tìm kiếm lấy từ ô tìm kiếm trên header (tham số ?q= trên URL).
"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { toast } from "../components/Feedback";
import { productVisual } from "../components/ProductVisual";
import Reveal from "../components/Reveal";
import { api, money, notifyCartChanged } from "../lib/api";

const CATEGORIES = [
  { key: "all", label: "✨ Tất cả", keywords: [] as string[] },
  { key: "ao", label: "👕 Áo", keywords: ["áo"] },
  { key: "quan", label: "👖 Quần", keywords: ["quần"] },
  { key: "giay-tui", label: "👟 Giày & túi", keywords: ["giày", "sneaker", "túi"] },
  { key: "phu-kien", label: "🧢 Phụ kiện", keywords: ["mũ", "nón"] },
];

const FEATURES = [
  {
    icon: "🔄",
    title: "Đổi trả 7 ngày",
    text: "Đổi trả trong 7 ngày kể từ khi nhận hàng, còn nguyên tem mác.",
  },
  {
    icon: "🚚",
    title: "Giao hàng nhanh",
    text: "Nội thành 20.000 VND, tỉnh khác 30.000 VND. Miễn phí đơn từ 500.000 VND.",
  },
  {
    icon: "🛡️",
    title: "Bảo hành rõ ràng",
    text: "Giày bảo hành keo chỉ 30 ngày, túi xách bảo hành khóa kéo 90 ngày.",
  },
  {
    icon: "🤖",
    title: "AI tư vấn 24/7",
    text: "Hỏi trợ lý AI về sản phẩm, đổi trả, phí ship và đơn hàng của bạn.",
  },
];

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = searchParams.get("q") || "";

  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("featured");
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api(`/products?q=${encodeURIComponent(query)}`)
      .then(setProducts)
      .catch(() => setProducts([]))
      .finally(() => setLoading(false));
  }, [query]);

  const visible = useMemo(() => {
    const cat = CATEGORIES.find((c) => c.key === category);
    let list = products;
    if (cat && cat.keywords.length > 0) {
      list = list.filter((p) => cat.keywords.some((k) => p.name.toLowerCase().includes(k)));
    }
    const sorted = [...list];
    if (sort === "price-asc") sorted.sort((a, b) => a.price - b.price);
    if (sort === "price-desc") sorted.sort((a, b) => b.price - a.price);
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name, "vi"));
    return sorted;
  }, [products, category, sort]);

  const addToCart = async (product: any) => {
    const variantId = product.variants?.[0]?.id;
    if (!variantId || addingId) return;
    setAddingId(product.id);
    try {
      await api("/cart/items", {
        method: "POST",
        body: JSON.stringify({ variant_id: variantId, quantity: 1 }),
      });
      notifyCartChanged();
      toast(`Đã thêm "${product.name}" vào giỏ hàng 🛒`);
    } catch (e: any) {
      toast(`${e.message} (cần đăng nhập trước)`, "error");
    } finally {
      setAddingId(null);
    }
  };

  return (
    <>
      {/* ---------- Hero ---------- */}
      <section className="hero p-4 p-lg-5 mb-4">
        <span
          className="hero-emoji-float d-none d-md-block"
          style={{ right: "12%", top: "16%" }}
          aria-hidden
        >
          👟
        </span>
        <span
          className="hero-emoji-float d-none d-lg-block"
          style={{ right: "26%", bottom: "10%", animationDelay: "1.2s", fontSize: "3rem" }}
          aria-hidden
        >
          👜
        </span>
        <span
          className="hero-emoji-float d-none d-md-block"
          style={{ right: "4%", bottom: "16%", animationDelay: "2s", fontSize: "2.6rem" }}
          aria-hidden
        >
          🧢
        </span>

        <div className="position-relative" style={{ zIndex: 1, maxWidth: 640 }}>
          <span
            className="badge rounded-pill mb-3"
            style={{
              background: "rgba(255,255,255,.16)",
              border: "1px solid rgba(255,255,255,.3)",
            }}
          >
            🤖 Shop thời trang có trợ lý AI
          </span>
          <h1 className="display-5 fw-bold lh-sm mb-3">
            Mặc đẹp mỗi ngày,
            <br />
            AI tư vấn tận tình
          </h1>
          <p className="lead mb-4" style={{ opacity: 0.88 }}>
            Áo thun, sneaker, túi xách và hơn nữa. Không chắc chọn size hay muốn biết chính sách đổi
            trả? Cứ hỏi trợ lý AI ở góc phải màn hình.
          </p>
          <div className="d-flex flex-wrap gap-2 mb-4">
            <a href="#san-pham" className="btn btn-accent btn-lg px-4">
              🛍️ Mua sắm ngay
            </a>
            <button
              className="btn btn-lg px-4 text-white"
              style={{
                background: "rgba(255,255,255,.14)",
                border: "1px solid rgba(255,255,255,.35)",
              }}
              onClick={() => window.dispatchEvent(new Event("open-chat"))}
            >
              💬 Chat với AI
            </button>
          </div>
          <div className="d-flex flex-wrap gap-2">
            <div className="hero-stat">
              <div className="fw-bold">7 ngày</div>
              <div className="small" style={{ opacity: 0.8 }}>
                đổi trả dễ dàng
              </div>
            </div>
            <div className="hero-stat">
              <div className="fw-bold">Miễn phí ship</div>
              <div className="small" style={{ opacity: 0.8 }}>
                cho đơn từ 500.000 VND
              </div>
            </div>
            <div className="hero-stat">
              <div className="fw-bold">24/7</div>
              <div className="small" style={{ opacity: 0.8 }}>
                AI tư vấn &amp; tra đơn
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Tài khoản demo ---------- */}
      <div
        className="d-flex flex-wrap align-items-center gap-2 px-3 py-2 mb-4 rounded-4 small"
        style={{ background: "#fff7ed", border: "1px solid #fed7aa", color: "#9a3412" }}
      >
        <span aria-hidden>🧪</span>
        <span>
          Bản demo — đăng nhập thử: <b>customer@shop.local / Customer123!</b> · quản trị:{" "}
          <b>admin@shop.local / Admin123!</b>
        </span>
        <Link
          href="/login"
          className="ms-auto fw-bold text-decoration-none"
          style={{ color: "#ea580c" }}
        >
          Đăng nhập →
        </Link>
      </div>

      {/* ---------- Danh mục + sắp xếp ---------- */}
      <div id="san-pham" className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h2 className="section-title h4 mb-0 me-2">Sản phẩm nổi bật</h2>
        <div className="d-flex gap-2 overflow-auto py-1" style={{ scrollbarWidth: "none" }}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.key}
              className={`cat-chip${category === cat.key ? " active" : ""}`}
              onClick={() => setCategory(cat.key)}
            >
              {cat.label}
            </button>
          ))}
        </div>
        <select
          className="form-select ms-auto"
          style={{ width: "auto", borderRadius: 12 }}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sắp xếp sản phẩm"
        >
          <option value="featured">Sắp xếp: Nổi bật</option>
          <option value="price-asc">Giá: Thấp đến cao</option>
          <option value="price-desc">Giá: Cao đến thấp</option>
          <option value="name">Tên: A đến Z</option>
        </select>
      </div>

      {query && (
        <p className="text-muted mb-3">
          Kết quả tìm kiếm cho <b>“{query}”</b> ({visible.length} sản phẩm){" "}
          <button
            className="btn btn-link btn-sm p-0 align-baseline"
            onClick={() => router.push("/")}
          >
            Xóa tìm kiếm
          </button>
        </p>
      )}

      {/* ---------- Lưới sản phẩm ---------- */}
      {loading ? (
        <div className="row g-3 g-lg-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div className="col-6 col-md-4 col-xl-3" key={i}>
              <div className="skeleton" style={{ height: 320 }} />
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="shop-card text-center py-5 px-3">
          <div style={{ fontSize: "3.4rem" }} aria-hidden>
            🔍
          </div>
          <h3 className="h5 fw-bold mt-2">Không tìm thấy sản phẩm nào</h3>
          <p className="text-muted mb-3">
            {query
              ? `Shop chưa có sản phẩm khớp với “${query}”. Thử từ khóa khác, ví dụ: áo thun, sneaker.`
              : "Chưa có sản phẩm — hãy chắc chắn API đang chạy rồi tải lại trang."}
          </p>
          <button className="btn btn-brand px-4" onClick={() => router.push("/")}>
            Xem tất cả sản phẩm
          </button>
        </div>
      ) : (
        <div className="row g-3 g-lg-4">
          {visible.map((p, index) => {
            const visual = productVisual(p.name);
            const totalStock = (p.variants || []).reduce(
              (sum: number, v: any) => sum + (v.stock_quantity || 0),
              0,
            );
            const outOfStock = totalStock <= 0;
            return (
              <div className="col-6 col-md-4 col-xl-3" key={p.id}>
                <Reveal delay={(index % 4) * 70} className="h-100">
                  <article className="product-card">
                    <Link
                      href={`/products/${p.id}`}
                      className="product-visual"
                      style={{ background: visual.bg }}
                      aria-label={p.name}
                    >
                      <span className={`pv-badge${outOfStock ? " out" : ""}`}>
                        {outOfStock ? "Hết hàng" : "Còn hàng"}
                      </span>
                      <span className="pv-emoji" aria-hidden>
                        {visual.emoji}
                      </span>
                    </Link>
                    <div className="p-3 d-flex flex-column flex-grow-1">
                      <Link href={`/products/${p.id}`} className="product-name">
                        {p.name}
                      </Link>
                      <p
                        className="text-muted small mt-1 mb-2"
                        style={{
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {p.description}
                      </p>
                      <div className="d-flex align-items-center gap-2 small text-muted mb-2">
                        <span
                          className="stock-dot"
                          style={{ background: outOfStock ? "#dc2626" : "#16a34a" }}
                        />
                        {outOfStock ? "Tạm hết hàng" : `Còn ${totalStock} sản phẩm`}
                        {p.variants?.length > 1 && <span>· {p.variants.length} lựa chọn</span>}
                      </div>
                      <div className="mt-auto">
                        <div className="price-text fs-5 mb-2">{money(p.price)}</div>
                        <button
                          className="btn btn-brand w-100"
                          onClick={() => addToCart(p)}
                          disabled={outOfStock || addingId === p.id}
                        >
                          {addingId === p.id ? (
                            <>
                              <span
                                className="spinner-border spinner-border-sm me-2"
                                role="status"
                              />
                              Đang thêm...
                            </>
                          ) : (
                            "🛒 Thêm vào giỏ"
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                </Reveal>
              </div>
            );
          })}
        </div>
      )}

      {/* ---------- Cam kết dịch vụ ---------- */}
      <section className="mt-5">
        <Reveal>
          <h2 className="section-title h4 text-center mb-1">Vì sao chọn ShopAI?</h2>
          <p className="text-muted text-center mb-4">
            Chính sách rõ ràng, giao hàng nhanh và luôn có AI hỗ trợ bạn.
          </p>
        </Reveal>
        <div className="row g-3">
          {FEATURES.map((f, i) => (
            <div className="col-6 col-lg-3" key={f.title}>
              <Reveal delay={i * 80} className="h-100">
                <div className="feature-tile">
                  <div className="feature-icon mb-3" aria-hidden>
                    {f.icon}
                  </div>
                  <h3 className="h6 fw-bold">{f.title}</h3>
                  <p className="text-muted small mb-0">{f.text}</p>
                </div>
              </Reveal>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Đang tải...</span>
          </div>
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
