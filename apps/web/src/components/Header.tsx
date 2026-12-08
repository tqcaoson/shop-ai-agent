// Header của shop: thanh thông báo, logo, ô tìm kiếm, menu,
// biểu tượng giỏ hàng có số lượng, và trạng thái đăng nhập.
//
// Trạng thái đăng nhập + số lượng giỏ chỉ đọc sau khi mount
// (trong useEffect) để lần render đầu ở client giống HTML server
// render, tránh lỗi hydration mismatch. Sau đó Header lắng nghe
// "auth-changed" và "cart-changed" để cập nhật ngay.
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { api, clearAuth, getStoredUser, getToken, type StoredUser } from "../lib/api";
import { toast } from "./Feedback";

const LINKS = [
  { href: "/", label: "Trang chủ" },
  { href: "/orders", label: "Đơn hàng" },
  { href: "/chat", label: "Chat AI" },
  // Chỉ hiện với ADMIN/STAFF sau khi mount (xem visibleLinks).
  { href: "/admin", label: "Quản trị", staffOnly: true },
];

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [user, setUser] = useState<StoredUser | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [badgePop, setBadgePop] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const prevCount = useRef(0);

  const refreshCart = useCallback(() => {
    if (!getToken()) {
      setCartCount(0);
      prevCount.current = 0;
      return;
    }
    api("/cart")
      .then((cart) => {
        const count = (cart.items || []).reduce((sum: number, item: any) => sum + item.quantity, 0);
        if (count > prevCount.current) {
          setBadgePop(true);
          setTimeout(() => setBadgePop(false), 450);
        }
        prevCount.current = count;
        setCartCount(count);
      })
      .catch(() => setCartCount(0));
  }, []);

  useEffect(() => {
    const refreshUser = () => {
      setUser(getStoredUser());
      refreshCart();
    };
    refreshUser();
    setMounted(true);
    window.addEventListener("auth-changed", refreshUser);
    window.addEventListener("cart-changed", refreshCart);
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("auth-changed", refreshUser);
      window.removeEventListener("cart-changed", refreshCart);
      window.removeEventListener("scroll", onScroll);
    };
  }, [refreshCart]);

  const logout = () => {
    clearAuth();
    toast("Đã đăng xuất. Hẹn gặp lại bạn!", "info");
    router.push("/");
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = keyword.trim();
    router.push(q ? `/?q=${encodeURIComponent(q)}` : "/");
    setMenuOpen(false);
  };

  const isStaff = user?.roles?.some((role) => role === "ADMIN" || role === "STAFF");
  const visibleLinks = LINKS.filter((link) => !link.staffOnly || !mounted || isStaff);

  return (
    <>
      <div className="announce-bar">
        <div className="container d-flex flex-wrap justify-content-center gap-x-4 gap-y-1 py-2 text-center">
          <span>
            🚚 <b>Miễn phí vận chuyển</b> cho đơn từ 500.000 VND
          </span>
          <span className="d-none d-md-inline">
            🔄 <b>Đổi trả 7 ngày</b> kể từ khi nhận hàng
          </span>
          <span className="d-none d-lg-inline">
            🤖 <b>Trợ lý AI</b> tư vấn 24/7 ở góc phải màn hình
          </span>
        </div>
      </div>

      <header className={`shop-header${scrolled ? " is-scrolled" : ""}`}>
        <div className="container">
          <div className="d-flex align-items-center gap-3 py-3">
            <Link href="/" className="shop-logo flex-none">
              <span className="shop-logo-mark" aria-hidden>
                🛍️
              </span>
              <span>
                <span className="shop-logo-text">
                  Shop<span className="text-grad">AI</span>
                </span>
                <span className="shop-logo-sub d-block">Thời trang &amp; AI</span>
              </span>
            </Link>

            <form className="header-search d-none d-md-block mx-2" onSubmit={submitSearch}>
              <span className="search-icon" aria-hidden>
                🔍
              </span>
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Tìm áo thun, sneaker, túi xách..."
                aria-label="Tìm sản phẩm"
              />
              <button type="submit">Tìm kiếm</button>
            </form>

            <nav className="d-none d-lg-flex align-items-center ms-auto">
              {visibleLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`header-nav-link${pathname === link.href ? " active" : ""}`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            <div className="d-flex align-items-center gap-2 ms-auto ms-lg-2">
              <Link href="/cart" className="header-icon-btn" aria-label="Giỏ hàng">
                <span aria-hidden>🛒</span>
                {mounted && cartCount > 0 && (
                  <span className={`cart-badge${badgePop ? " pop" : ""}`}>{cartCount}</span>
                )}
              </Link>

              {mounted && user ? (
                <>
                  <Link href="/account" className="user-chip d-none d-sm-inline-flex">
                    <span className="user-avatar" aria-hidden>
                      {user.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="text-truncate" style={{ maxWidth: 130 }}>
                      {user.name}
                    </span>
                    {user.roles?.includes("ADMIN") && (
                      <span className="badge bg-warning text-dark">ADMIN</span>
                    )}
                    {user.roles?.includes("STAFF") && (
                      <span className="badge bg-info text-dark">STAFF</span>
                    )}
                  </Link>
                  <button
                    className="btn btn-ghost btn-sm d-none d-sm-inline-block"
                    onClick={logout}
                  >
                    Đăng xuất
                  </button>
                </>
              ) : (
                <Link href="/login" className="btn btn-brand btn-sm px-3 py-2">
                  Đăng nhập
                </Link>
              )}

              <button
                className="header-icon-btn d-lg-none"
                onClick={() => setMenuOpen((open) => !open)}
                aria-label="Mở menu"
                aria-expanded={menuOpen}
              >
                <span aria-hidden>{menuOpen ? "✕" : "☰"}</span>
              </button>
            </div>
          </div>

          {/* Tìm kiếm + menu trên mobile */}
          <div className="d-md-none pb-3">
            <form className="header-search" onSubmit={submitSearch}>
              <span className="search-icon" aria-hidden>
                🔍
              </span>
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Tìm sản phẩm..."
                aria-label="Tìm sản phẩm"
              />
              <button type="submit">Tìm</button>
            </form>
          </div>
          {menuOpen && (
            <nav className="d-lg-none pb-3 fade-up">
              <div className="d-flex flex-column">
                {visibleLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`header-nav-link${pathname === link.href ? " active" : ""}`}
                    onClick={() => setMenuOpen(false)}
                  >
                    {link.label}
                  </Link>
                ))}
                {mounted && user && (
                  <>
                    <Link
                      href="/account"
                      className="header-nav-link"
                      onClick={() => setMenuOpen(false)}
                    >
                      Tài khoản của tôi
                    </Link>
                    <button
                      className="header-nav-link text-start border-0 bg-transparent"
                      onClick={() => {
                        setMenuOpen(false);
                        logout();
                      }}
                    >
                      Đăng xuất
                    </button>
                  </>
                )}
              </div>
            </nav>
          )}
        </div>
      </header>
    </>
  );
}
