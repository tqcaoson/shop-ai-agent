// Trang quản trị của shop, chia theo tab:
// - Tổng quan: số liệu nhanh, đơn chờ xử lý, sản phẩm sắp hết hàng.
// - Sản phẩm: tạo mới, sửa tên/giá/mô tả, sửa tồn kho biến thể, ẩn/hiện.
// - Đơn hàng: lọc theo trạng thái, xác nhận -> giao -> đã giao, hủy đơn.
// - Người dùng + AI & chi phí: chỉ ADMIN (API chặn bằng quyền user.manage).
//
// Chỉ ADMIN/STAFF mới vào được (chặn ở giao diện; API vẫn là nơi chặn
// thật bằng từng quyền, kể cả khi sửa dữ liệu trong trình duyệt).
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { confirmDialog, toast } from "../../components/Feedback";
import { productVisual } from "../../components/ProductVisual";
import { api, getStoredUser, money } from "../../lib/api";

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

/** Nút chuyển trạng thái tiếp theo cho từng trạng thái đơn. */
const NEXT_ACTIONS: Record<string, { status: string; label: string; className: string }[]> = {
  PENDING: [
    { status: "CONFIRMED", label: "✅ Xác nhận", className: "btn-brand" },
    { status: "CANCELLED", label: "Hủy", className: "btn-outline-danger" },
  ],
  CONFIRMED: [
    { status: "SHIPPING", label: "🚚 Giao hàng", className: "btn-brand" },
    { status: "CANCELLED", label: "Hủy", className: "btn-outline-danger" },
  ],
  SHIPPING: [{ status: "DELIVERED", label: "📦 Đã giao", className: "btn-brand" }],
  DELIVERED: [],
  CANCELLED: [],
};

type TabKey = "overview" | "products" | "orders" | "users" | "ai";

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

export default function Admin() {
  const [tab, setTab] = useState<TabKey>("overview");
  const [canManage, setCanManage] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [orders, setOrders] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [usage, setUsage] = useState<any>(null);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [orderFilter, setOrderFilter] = useState("ALL");
  const [busy, setBusy] = useState(false);

  // Form tạo sản phẩm
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newPrice, setNewPrice] = useState(199000);
  const [newStock, setNewStock] = useState(20);

  // Sản phẩm đang sửa (mở hộp thoại)
  const [editing, setEditing] = useState<any>(null);

  const loadAll = useCallback((admin: boolean) => {
    api("/orders")
      .then(setOrders)
      .catch(() => setOrders([]));
    api("/products?include_inactive=1")
      .then(setProducts)
      .catch(() => setProducts([]));
    api("/agent/approvals")
      .then(setApprovals)
      .catch(() => setApprovals([]));
    if (admin) {
      api("/users")
        .then(setUsers)
        .catch(() => setUsers([]));
      api("/agent/usage")
        .then(setUsage)
        .catch(() => setUsage(null));
    }
  }, []);

  useEffect(() => {
    const user = getStoredUser();
    const allowed = !!user?.roles?.some((role) => role === "ADMIN" || role === "STAFF");
    const admin = !!user?.roles?.includes("ADMIN");
    setCanManage(allowed);
    setIsAdmin(admin);
    if (allowed) loadAll(admin);
  }, [loadAll]);

  const refresh = () => loadAll(isAdmin);

  const changeOrderStatus = async (order: any, status: string) => {
    if (status === "CANCELLED") {
      const ok = await confirmDialog(`Hủy đơn ${order.order_number}? Tồn kho sẽ được hoàn lại.`);
      if (!ok) return;
    }
    setBusy(true);
    try {
      await api(`/orders/${order.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast(`Đơn ${order.order_number}: ${STATUS_TEXT[status]}`);
      refresh();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  // Duyệt/từ chối yêu cầu hủy đơn giá trị lớn từ chat AI.
  const decideApproval = async (request: any, approve: boolean) => {
    const ok = await confirmDialog(
      approve
        ? `Duyệt hủy đơn ${request.order_number} (${money(request.total_amount)})? Tồn kho sẽ được hoàn lại.`
        : `Từ chối yêu cầu hủy đơn ${request.order_number}? Đơn vẫn giữ nguyên.`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      const d = await api(`/agent/approvals/${request.id}/${approve ? "approve" : "reject"}`, {
        method: "POST",
      });
      toast(d.message);
      refresh();
    } catch (e: any) {
      toast(e.message, "error");
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const createProduct = async () => {
    if (!newName.trim()) {
      toast("Hãy nhập tên sản phẩm.", "error");
      return;
    }
    setBusy(true);
    try {
      await api("/products", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          description: newDescription.trim(),
          price: newPrice,
          stock: newStock,
        }),
      });
      toast(`Đã tạo sản phẩm "${newName.trim()}" 🎉`);
      setNewName("");
      setNewDescription("");
      refresh();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleProductStatus = async (product: any) => {
    const next = product.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    setBusy(true);
    try {
      await api(`/products/${product.id}`, {
        method: "PUT",
        body: JSON.stringify({ status: next }),
      });
      toast(
        next === "INACTIVE"
          ? `Đã ẩn "${product.name}" khỏi trang chủ.`
          : `Đã hiện lại "${product.name}".`,
        "info",
      );
      refresh();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const saveEditing = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await api(`/products/${editing.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: editing.name,
          description: editing.description,
          price: Number(editing.price),
        }),
      });
      // Lưu tồn kho/giá từng biến thể nếu có thay đổi.
      for (const variant of editing.variants) {
        await api(`/products/${editing.id}/variants/${variant.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            stock_quantity: Number(variant.stock_quantity),
            price: Number(variant.price),
          }),
        });
      }
      toast(`Đã lưu "${editing.name}" ✅`);
      setEditing(null);
      refresh();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  if (canManage === null) {
    return (
      <div className="d-grid gap-3">
        <div className="skeleton" style={{ height: 110 }} />
        <div className="skeleton" style={{ height: 240 }} />
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="shop-card text-center py-5 px-3 fade-up">
        <div style={{ fontSize: "3.4rem" }} aria-hidden>
          🚫
        </div>
        <h1 className="h5 fw-bold mt-2">Bạn không có quyền truy cập trang này</h1>
        <p className="text-muted">
          Chỉ tài khoản ADMIN hoặc STAFF mới được vào quản trị. Đăng nhập thử bằng admin@shop.local
          / Admin123!
        </p>
        <div className="d-flex gap-2 justify-content-center">
          <Link href="/login" className="btn btn-brand px-4">
            Đăng nhập
          </Link>
          <Link href="/" className="btn btn-ghost px-4">
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  const revenue = orders
    .filter((o) => o.status !== "CANCELLED")
    .reduce((sum, o) => sum + o.total_amount, 0);
  const pendingOrders = orders.filter((o) => o.status === "PENDING");
  const activeProducts = products.filter((p) => p.status === "ACTIVE");
  const lowStock = activeProducts
    .map((p) => ({
      product: p,
      stock: (p.variants || []).reduce((s: number, v: any) => s + v.stock_quantity, 0),
    }))
    .filter((x) => x.stock <= 5)
    .sort((a, b) => a.stock - b.stock);

  const stats = [
    { icon: "📦", label: "Tổng đơn hàng", value: String(orders.length), bg: "rgba(37,99,235,.1)" },
    {
      icon: "⏳",
      label: "Đơn chờ xử lý",
      value: String(pendingOrders.length),
      bg: "rgba(245,158,11,.12)",
    },
    { icon: "💰", label: "Doanh thu (chưa hủy)", value: money(revenue), bg: "rgba(22,163,74,.1)" },
    {
      icon: "👕",
      label: "Sản phẩm đang bán",
      value: String(activeProducts.length),
      bg: "rgba(109,40,217,.1)",
    },
  ];

  const tabs: { key: TabKey; label: string }[] = [
    { key: "overview", label: "📊 Tổng quan" },
    { key: "products", label: "👕 Sản phẩm" },
    {
      key: "orders",
      label: `📦 Đơn hàng${pendingOrders.length ? ` (${pendingOrders.length} chờ)` : ""}`,
    },
    ...(isAdmin
      ? [
          { key: "users" as TabKey, label: "👥 Người dùng" },
          { key: "ai" as TabKey, label: "🤖 AI & chi phí" },
        ]
      : []),
  ];

  const visibleOrders =
    orderFilter === "ALL" ? orders : orders.filter((o) => o.status === orderFilter);

  const orderActions = (order: any) => (
    <div className="d-flex gap-1 flex-wrap justify-content-end">
      {(NEXT_ACTIONS[order.status] || []).map((action) => (
        <button
          key={action.status}
          className={`btn btn-sm ${action.className}`}
          style={{ borderRadius: 10 }}
          disabled={busy}
          onClick={() => changeOrderStatus(order, action.status)}
        >
          {action.label}
        </button>
      ))}
      <Link
        href={`/orders/${order.id}`}
        className="btn btn-sm btn-ghost"
        style={{ borderRadius: 10 }}
      >
        Chi tiết
      </Link>
    </div>
  );

  return (
    <div className="fade-up">
      <h1 className="section-title h3 mb-1">Quản trị shop</h1>
      <p className="text-muted mb-3">
        Quản lý sản phẩm, xử lý đơn hàng{isAdmin ? ", người dùng và chi phí AI" : ""}.
      </p>

      <div className="admin-tabs mb-4">
        {tabs.map((t) => (
          <button
            key={t.key}
            className={`admin-tab${tab === t.key ? " active" : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ---------- Tổng quan ---------- */}
      {tab === "overview" && (
        <>
          <div className="row g-3 mb-4">
            {stats.map((stat) => (
              <div className="col-6 col-lg-3" key={stat.label}>
                <div className="shop-card p-3 h-100 d-flex align-items-center gap-3">
                  <div
                    className="rounded-4 d-grid flex-none"
                    style={{
                      width: 52,
                      height: 52,
                      placeItems: "center",
                      fontSize: "1.5rem",
                      background: stat.bg,
                    }}
                    aria-hidden
                  >
                    {stat.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="fw-bold fs-5 text-truncate">{stat.value}</div>
                    <div className="text-muted small">{stat.label}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="row g-3">
            <div className="col-lg-7">
              <div className="shop-card p-4 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h2 className="h5 fw-bold mb-0">⏳ Đơn chờ xử lý</h2>
                  <button
                    className="btn btn-link btn-sm fw-bold p-0"
                    onClick={() => setTab("orders")}
                  >
                    Xem tất cả đơn →
                  </button>
                </div>
                {pendingOrders.length === 0 ? (
                  <p className="text-muted mb-0">Không có đơn nào đang chờ. 🎉</p>
                ) : (
                  <div className="d-grid gap-2">
                    {pendingOrders.slice(0, 5).map((o) => (
                      <div
                        key={o.id}
                        className="d-flex flex-wrap justify-content-between align-items-center gap-2 border rounded-4 p-3"
                      >
                        <div>
                          <div className="fw-bold">{o.order_number}</div>
                          <div className="text-muted small">
                            📍 {o.shipping_address} · {money(o.total_amount)}
                          </div>
                        </div>
                        {orderActions(o)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="col-lg-5">
              <div className="shop-card p-4 h-100">
                <h2 className="h5 fw-bold mb-3">⚠️ Sắp hết hàng</h2>
                {lowStock.length === 0 ? (
                  <p className="text-muted mb-0">Tồn kho ổn, chưa có sản phẩm nào sắp hết.</p>
                ) : (
                  <div className="d-grid gap-2">
                    {lowStock.map(({ product, stock }) => (
                      <div
                        key={product.id}
                        className="d-flex justify-content-between align-items-center border rounded-4 p-3"
                      >
                        <span className="fw-semibold">
                          {productVisual(product.name).emoji} {product.name}
                        </span>
                        <span
                          className={`badge rounded-pill ${stock === 0 ? "bg-danger" : "bg-warning text-dark"}`}
                        >
                          Còn {stock}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <button className="btn btn-ghost w-100 mt-3" onClick={() => setTab("products")}>
                  Quản lý sản phẩm
                </button>
              </div>
            </div>
          </div>

          {approvals.length > 0 && (
            <div className="shop-card p-4 mt-3">
              <h2 className="h5 fw-bold mb-1">🛡️ Yêu cầu duyệt hủy đơn lớn (từ chat AI)</h2>
              <p className="text-muted small mb-3">
                Khách hủy đơn giá trị lớn qua trợ lý AI phải có nhân viên duyệt. Duyệt xong đơn
                mới bị hủy và hoàn tồn kho.
              </p>
              <div className="d-grid gap-2">
                {approvals.map((r) => (
                  <div
                    key={r.id}
                    className="d-flex flex-wrap justify-content-between align-items-center gap-2 border rounded-4 p-3"
                  >
                    <div>
                      <div className="fw-bold">
                        {r.order_number} · {money(r.total_amount)}
                      </div>
                      <div className="text-muted small">
                        {r.customer_name} ({r.customer_email}) ·{" "}
                        {new Date(r.created_at).toLocaleString("vi-VN")} · trạng thái đơn:{" "}
                        {STATUS_TEXT[r.order_status] || r.order_status}
                      </div>
                    </div>
                    {r.status === "PENDING" ? (
                      <div className="d-flex gap-2">
                        <button
                          className="btn btn-sm btn-danger fw-bold rounded-pill px-3"
                          disabled={busy}
                          onClick={() => decideApproval(r, true)}
                        >
                          ✅ Duyệt hủy
                        </button>
                        <button
                          className="btn btn-sm btn-outline-secondary fw-bold rounded-pill px-3"
                          disabled={busy}
                          onClick={() => decideApproval(r, false)}
                        >
                          Từ chối
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`badge rounded-pill ${r.status === "APPROVED" ? "bg-danger" : "bg-secondary"}`}
                      >
                        {r.status === "APPROVED" ? "Đã duyệt hủy" : "Đã từ chối"}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------- Sản phẩm ---------- */}
      {tab === "products" && (
        <>
          <div className="shop-card p-4 mb-4">
            <h2 className="h5 fw-bold mb-3">➕ Tạo sản phẩm mới</h2>
            <div className="row g-2 align-items-end">
              <div className="col-md-4">
                <label className="form-label fw-semibold" htmlFor="newName">
                  Tên sản phẩm
                </label>
                <input
                  id="newName"
                  className="form-control"
                  style={{ borderRadius: 12 }}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ví dụ: Áo khoác gió"
                />
              </div>
              <div className="col-md-4">
                <label className="form-label fw-semibold" htmlFor="newDescription">
                  Mô tả
                </label>
                <input
                  id="newDescription"
                  className="form-control"
                  style={{ borderRadius: 12 }}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Mô tả ngắn"
                />
              </div>
              <div className="col-md-2">
                <label className="form-label fw-semibold" htmlFor="newPrice">
                  Giá (VND)
                </label>
                <input
                  id="newPrice"
                  type="number"
                  className="form-control"
                  style={{ borderRadius: 12 }}
                  value={newPrice}
                  onChange={(e) => setNewPrice(Number(e.target.value))}
                />
              </div>
              <div className="col-md-1">
                <label className="form-label fw-semibold" htmlFor="newStock">
                  Tồn kho
                </label>
                <input
                  id="newStock"
                  type="number"
                  className="form-control"
                  style={{ borderRadius: 12 }}
                  value={newStock}
                  onChange={(e) => setNewStock(Number(e.target.value))}
                />
              </div>
              <div className="col-md-1">
                <button className="btn btn-brand w-100" onClick={createProduct} disabled={busy}>
                  Tạo
                </button>
              </div>
            </div>
          </div>

          <div className="shop-card overflow-hidden">
            <div className="table-responsive">
              <table className="table table-hover mb-0 admin-table">
                <thead>
                  <tr>
                    <th className="ps-4">Sản phẩm</th>
                    <th>Giá</th>
                    <th>Tồn kho</th>
                    <th>Trạng thái</th>
                    <th className="text-end pe-4">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => {
                    const stock = (p.variants || []).reduce(
                      (s: number, v: any) => s + v.stock_quantity,
                      0,
                    );
                    const visual = productVisual(p.name);
                    return (
                      <tr key={p.id} style={p.status !== "ACTIVE" ? { opacity: 0.55 } : undefined}>
                        <td className="ps-4">
                          <div className="d-flex align-items-center gap-2">
                            <span
                              className="rounded-3 d-grid flex-none"
                              style={{
                                width: 42,
                                height: 42,
                                placeItems: "center",
                                background: visual.bg,
                                fontSize: "1.3rem",
                              }}
                              aria-hidden
                            >
                              {visual.emoji}
                            </span>
                            <div className="min-w-0">
                              <div className="fw-bold text-truncate" style={{ maxWidth: 260 }}>
                                {p.name}
                              </div>
                              <div
                                className="text-muted small text-truncate"
                                style={{ maxWidth: 260 }}
                              >
                                {p.description || "—"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="price-text">{money(p.price)}</td>
                        <td>
                          <span
                            className={`badge rounded-pill ${stock === 0 ? "bg-danger" : stock <= 5 ? "bg-warning text-dark" : "bg-success"}`}
                          >
                            {stock}
                          </span>
                          <span className="text-muted small ms-1">
                            ({p.variants?.length || 0} biến thể)
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge rounded-pill ${p.status === "ACTIVE" ? "bg-success" : "bg-secondary"}`}
                          >
                            {p.status === "ACTIVE" ? "Đang bán" : "Đã ẩn"}
                          </span>
                        </td>
                        <td className="text-end pe-4">
                          <div className="d-flex gap-1 justify-content-end flex-wrap">
                            <button
                              className="btn btn-sm btn-ghost"
                              style={{ borderRadius: 10 }}
                              onClick={() => setEditing(JSON.parse(JSON.stringify(p)))}
                            >
                              ✏️ Sửa
                            </button>
                            <button
                              className="btn btn-sm btn-ghost"
                              style={{ borderRadius: 10 }}
                              disabled={busy}
                              onClick={() => toggleProductStatus(p)}
                            >
                              {p.status === "ACTIVE" ? "🙈 Ẩn" : "👁️ Hiện"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ---------- Đơn hàng ---------- */}
      {tab === "orders" && (
        <>
          <div className="d-flex gap-2 overflow-auto mb-3" style={{ scrollbarWidth: "none" }}>
            {["ALL", "PENDING", "CONFIRMED", "SHIPPING", "DELIVERED", "CANCELLED"].map((s) => (
              <button
                key={s}
                className={`cat-chip${orderFilter === s ? " active" : ""}`}
                onClick={() => setOrderFilter(s)}
              >
                {s === "ALL" ? "Tất cả" : STATUS_TEXT[s]} (
                {s === "ALL" ? orders.length : orders.filter((o) => o.status === s).length})
              </button>
            ))}
          </div>
          {visibleOrders.length === 0 ? (
            <div className="shop-card text-center py-4 text-muted">
              Không có đơn nào ở trạng thái này.
            </div>
          ) : (
            <div className="shop-card overflow-hidden">
              <div className="table-responsive">
                <table className="table table-hover mb-0 admin-table">
                  <thead>
                    <tr>
                      <th className="ps-4">Mã đơn</th>
                      <th>Ngày đặt</th>
                      <th>Địa chỉ giao</th>
                      <th>Trạng thái</th>
                      <th className="text-end">Tổng tiền</th>
                      <th className="text-end pe-4">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="ps-4 fw-bold">{o.order_number}</td>
                        <td className="text-muted">
                          {o.created_at ? new Date(o.created_at).toLocaleDateString("vi-VN") : "—"}
                        </td>
                        <td className="text-muted">{o.shipping_address}</td>
                        <td>
                          <span
                            className={`badge rounded-pill ${STATUS_BADGE[o.status] || "bg-secondary"}`}
                          >
                            {STATUS_TEXT[o.status] || o.status}
                          </span>
                        </td>
                        <td className="text-end price-text">{money(o.total_amount)}</td>
                        <td className="pe-4">{orderActions(o)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------- Người dùng (ADMIN) ---------- */}
      {tab === "users" && isAdmin && (
        <div className="shop-card overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover mb-0 admin-table">
              <thead>
                <tr>
                  <th className="ps-4">Người dùng</th>
                  <th>Email</th>
                  <th>Vai trò</th>
                  <th>Ngày tạo</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="ps-4">
                      <div className="d-flex align-items-center gap-2">
                        <span className="user-avatar" aria-hidden>
                          {String(u.name).charAt(0).toUpperCase()}
                        </span>
                        <span className="fw-bold">{u.name}</span>
                      </div>
                    </td>
                    <td className="text-muted">{u.email}</td>
                    <td>
                      {(u.roles || []).map((role: string) => (
                        <span
                          key={role}
                          className={`badge rounded-pill me-1 ${
                            role === "ADMIN"
                              ? "bg-warning text-dark"
                              : role === "STAFF"
                                ? "bg-info text-dark"
                                : "bg-light text-dark border"
                          }`}
                        >
                          {role}
                        </span>
                      ))}
                    </td>
                    <td className="text-muted">
                      {u.created_at ? new Date(u.created_at).toLocaleDateString("vi-VN") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------- AI & chi phí (ADMIN) ---------- */}
      {tab === "ai" && isAdmin && (
        <>
          {!usage ? (
            <div className="shop-card text-center py-4 text-muted">Chưa tải được dữ liệu AI.</div>
          ) : (
            <>
              <div className="row g-3 mb-4">
                {[
                  { label: "Ngân sách AI hôm nay", data: usage.budget.daily },
                  { label: "Ngân sách AI tháng này", data: usage.budget.monthly },
                ].map(({ label, data }) => (
                  <div className="col-md-6" key={label}>
                    <div className="shop-card p-4 h-100">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span className="fw-bold">{label}</span>
                        <span
                          className="badge rounded-pill"
                          style={{ background: "rgba(109,40,217,.1)", color: "#6d28d9" }}
                        >
                          {usage.budget.action}
                        </span>
                      </div>
                      <div className="fs-4 fw-bold mb-1">
                        ${Number(data.used).toFixed(4)}{" "}
                        <span className="text-muted fs-6 fw-semibold">/ ${data.budget}</span>
                      </div>
                      <div className="budget-bar mb-2">
                        <div style={{ width: `${Math.min(100, data.pct * 100)}%` }} />
                      </div>
                      <div className="text-muted small">
                        Đã dùng {(data.pct * 100).toFixed(1)}% · Model hiện tại:{" "}
                        {usage.budget.effectiveModel}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <h2 className="h5 fw-bold mb-3">Lịch sử gọi AI gần đây</h2>
              {usage.logs.length === 0 ? (
                <div className="shop-card text-center py-4 text-muted">
                  Chưa có lượt gọi OpenAI nào (chưa cấu hình OPENAI_API_KEY thì agent chạy chế độ
                  local, không tốn chi phí).
                </div>
              ) : (
                <div className="shop-card overflow-hidden">
                  <div className="table-responsive">
                    <table className="table table-hover mb-0 admin-table">
                      <thead>
                        <tr>
                          <th className="ps-4">Thời gian</th>
                          <th>Model</th>
                          <th className="text-end">Token vào</th>
                          <th className="text-end">Token ra</th>
                          <th className="text-end pe-4">Chi phí ước tính</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usage.logs.map((log: any) => (
                          <tr key={log.id}>
                            <td className="ps-4 text-muted">
                              {new Date(log.created_at).toLocaleString("vi-VN")}
                            </td>
                            <td className="fw-semibold">{log.model}</td>
                            <td className="text-end">{log.input_tokens}</td>
                            <td className="text-end">{log.output_tokens}</td>
                            <td className="text-end pe-4">
                              ${Number(log.estimated_cost).toFixed(6)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ---------- Hộp thoại sửa sản phẩm ---------- */}
      {editing && (
        <div className="confirm-backdrop" onClick={() => setEditing(null)}>
          <div
            className="confirm-box text-start"
            style={{ maxWidth: 560 }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="h5 fw-bold mb-3">✏️ Sửa sản phẩm</h2>
            <div className="mb-3">
              <label className="form-label fw-semibold" htmlFor="editName">
                Tên sản phẩm
              </label>
              <input
                id="editName"
                className="form-control"
                style={{ borderRadius: 12 }}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </div>
            <div className="mb-3">
              <label className="form-label fw-semibold" htmlFor="editDescription">
                Mô tả
              </label>
              <textarea
                id="editDescription"
                className="form-control"
                style={{ borderRadius: 12 }}
                rows={2}
                value={editing.description || ""}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              />
            </div>
            <div className="mb-3">
              <label className="form-label fw-semibold" htmlFor="editPrice">
                Giá hiển thị (VND)
              </label>
              <input
                id="editPrice"
                type="number"
                className="form-control"
                style={{ borderRadius: 12 }}
                value={editing.price}
                onChange={(e) => setEditing({ ...editing, price: e.target.value })}
              />
            </div>
            <div className="fw-bold mb-2">Biến thể (tồn kho / giá)</div>
            <div className="d-grid gap-2 mb-4" style={{ maxHeight: 220, overflowY: "auto" }}>
              {editing.variants.map((variant: any, index: number) => (
                <div key={variant.id} className="d-flex align-items-center gap-2">
                  <span className="flex-grow-1 small fw-semibold">
                    {variantLabel(variant)}
                    <span className="text-muted fw-normal"> · {variant.sku}</span>
                  </span>
                  <input
                    type="number"
                    className="form-control"
                    style={{ width: 100, borderRadius: 10 }}
                    aria-label={`Tồn kho ${variantLabel(variant)}`}
                    value={variant.stock_quantity}
                    onChange={(e) => {
                      const variants = [...editing.variants];
                      variants[index] = { ...variant, stock_quantity: e.target.value };
                      setEditing({ ...editing, variants });
                    }}
                  />
                  <input
                    type="number"
                    className="form-control"
                    style={{ width: 130, borderRadius: 10 }}
                    aria-label={`Giá ${variantLabel(variant)}`}
                    value={variant.price}
                    onChange={(e) => {
                      const variants = [...editing.variants];
                      variants[index] = { ...variant, price: e.target.value };
                      setEditing({ ...editing, variants });
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="d-flex gap-2 justify-content-end">
              <button className="btn btn-ghost px-4" onClick={() => setEditing(null)}>
                Hủy
              </button>
              <button className="btn btn-brand px-4" onClick={saveEditing} disabled={busy}>
                {busy ? (
                  <span className="spinner-border spinner-border-sm" role="status" />
                ) : (
                  "Lưu thay đổi"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
