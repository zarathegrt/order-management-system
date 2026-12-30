import { useCallback, useEffect, useMemo, useState } from "react";
import {
  IconActivity,
  IconAlertTriangle,
  IconBox,
  IconCheckCircle,
  IconClock,
  IconLayers,
  IconLogOut,
  IconMenu,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShield,
  IconX,
} from "../components/Icons.jsx";
import { apiRequest } from "../lib/api.js";

function formatDateTime(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function AdminInventoryDashboard({ user, onLogout, onUnauthorized }) {
  const [activePage, setActivePage] = useState("inventory"); // inventory | history
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [products, setProducts] = useState([]);
  const [summary, setSummary] = useState({
    totalProducts: 0,
    activeProducts: 0,
    inactiveProducts: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    totalStockUnits: 0,
  });
  const [adjustments, setAdjustments] = useState([]);
  const [historyProductId, setHistoryProductId] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [stockFilter, setStockFilter] = useState("ALL"); // ALL | IN_STOCK | LOW_STOCK | OUT_OF_STOCK | INACTIVE
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  // Add / Edit Product modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formStock, setFormStock] = useState("0");
  const [formThreshold, setFormThreshold] = useState("10");
  const [formActive, setFormActive] = useState(true);
  const [formErrors, setFormErrors] = useState({});
  const [savingProduct, setSavingProduct] = useState(false);

  // Stock Adjustment modal
  const [adjustModalProduct, setAdjustModalProduct] = useState(null);
  const [adjustOp, setAdjustOp] = useState("INCREASE");
  const [adjustQty, setAdjustQty] = useState("1");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustError, setAdjustError] = useState("");
  const [adjustSubmitting, setAdjustSubmitting] = useState(false);

  useEffect(() => {
    if (!successMessage) return;
    const t = setTimeout(() => setSuccessMessage(""), 4500);
    return () => clearTimeout(t);
  }, [successMessage]);

  const loadAll = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (isRefresh) setRefreshing(true);
      setErrorMessage("");
      try {
        const adjUrl = historyProductId
          ? `/api/admin/inventory/adjustments?productId=${historyProductId}&limit=100`
          : "/api/admin/inventory/adjustments?limit=100";
        const [prodList, sumData, adjList] = await Promise.all([
          apiRequest("/api/admin/products"),
          apiRequest("/api/admin/inventory/summary"),
          apiRequest(adjUrl),
        ]);
        if (Array.isArray(prodList)) setProducts(prodList);
        if (sumData) setSummary(sumData);
        if (Array.isArray(adjList)) setAdjustments(adjList);
      } catch (err) {
        if (err.status === 401) {
          onUnauthorized();
          return;
        }
        setErrorMessage(err.message || "Could not load inventory data.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [historyProductId, onUnauthorized]
  );

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === "INACTIVE" && p.active) return false;
      if (stockFilter === "IN_STOCK" && (!p.active || p.stockStatus !== "IN_STOCK")) return false;
      if (stockFilter === "LOW_STOCK" && (!p.active || p.stockStatus !== "LOW_STOCK")) return false;
      if (stockFilter === "OUT_OF_STOCK" && p.stockStatus !== "OUT_OF_STOCK") return false;
      if (q) {
        const match =
          String(p.id).includes(q) ||
          (p.name || "").toLowerCase().includes(q) ||
          (p.description || "").toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [products, searchQuery, stockFilter]);

  const openAddModal = () => {
    setEditingProduct(null);
    setFormName("");
    setFormDesc("");
    setFormStock("0");
    setFormThreshold("10");
    setFormActive(true);
    setFormErrors({});
    setProductModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    setFormName(product.name || "");
    setFormDesc(product.description || "");
    setFormStock(String(product.stockQuantity ?? 0));
    setFormThreshold(String(product.lowStockThreshold ?? 10));
    setFormActive(Boolean(product.active));
    setFormErrors({});
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!formName.trim()) errs.name = "Product name is required.";
    const parsedThreshold = Number(formThreshold);
    if (!Number.isInteger(parsedThreshold) || parsedThreshold < 0) {
      errs.lowStockThreshold = "Low-stock threshold must be 0 or greater.";
    }
    const parsedStock = Number(formStock);
    if (!editingProduct && (!Number.isInteger(parsedStock) || parsedStock < 0)) {
      errs.stockQuantity = "Initial stock cannot be negative.";
    }
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setSavingProduct(true);
    setErrorMessage("");
    try {
      if (editingProduct) {
        const updated = await apiRequest(`/api/admin/products/${editingProduct.id}`, {
          method: "PUT",
          body: JSON.stringify({
            name: formName.trim(),
            description: formDesc.trim(),
            stockQuantity: editingProduct.stockQuantity,
            lowStockThreshold: parsedThreshold,
            active: formActive,
          }),
        });
        setSuccessMessage(`Product "${updated.name}" updated.`);
      } else {
        const created = await apiRequest("/api/admin/products", {
          method: "POST",
          body: JSON.stringify({
            name: formName.trim(),
            description: formDesc.trim(),
            stockQuantity: parsedStock,
            lowStockThreshold: parsedThreshold,
            active: formActive,
          }),
        });
        setSuccessMessage(`Product "${created.name}" added with ${created.stockQuantity} units.`);
      }
      setProductModalOpen(false);
      await loadAll({ isRefresh: true });
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMessage(err.message || "Could not save product.");
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleActive = async (product) => {
    setErrorMessage("");
    try {
      const action = product.active ? "deactivate" : "activate";
      const updated = await apiRequest(`/api/admin/products/${product.id}/${action}`, {
        method: "POST",
      });
      setSuccessMessage(
        `Product "${updated.name}" is now ${updated.active ? "Active" : "Inactive"}.`
      );
      await loadAll({ isRefresh: true });
    } catch (err) {
      setErrorMessage(err.message || "Could not update product status.");
    }
  };

  const openAdjustModal = (product, defaultOp = "INCREASE") => {
    setAdjustModalProduct(product);
    setAdjustOp(defaultOp);
    setAdjustQty("1");
    setAdjustReason("");
    setAdjustError("");
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    setAdjustError("");
    const qty = Number(adjustQty);
    if (!Number.isInteger(qty) || qty < 1) {
      setAdjustError("Adjustment quantity must be a whole number of at least 1.");
      return;
    }
    if (adjustOp === "DECREASE" && qty > adjustModalProduct.stockQuantity) {
      setAdjustError(
        `Cannot decrease by ${qty}. Only ${adjustModalProduct.stockQuantity} units in stock.`
      );
      return;
    }

    setAdjustSubmitting(true);
    try {
      const updated = await apiRequest(
        `/api/admin/products/${adjustModalProduct.id}/adjust-stock`,
        {
          method: "POST",
          body: JSON.stringify({
            operation: adjustOp,
            quantity: qty,
            reason: adjustReason.trim() || undefined,
          }),
        }
      );
      setSuccessMessage(
        `Stock for "${updated.name}" updated to ${updated.stockQuantity} units.`
      );
      setAdjustModalProduct(null);
      await loadAll({ isRefresh: true });
    } catch (err) {
      setAdjustError(err.message || "Could not adjust stock.");
    } finally {
      setAdjustSubmitting(false);
    }
  };

  const stockBadge = (p) => {
    if (!p.active) {
      return <span className="event-status-badge status-inactive">Inactive</span>;
    }
    if (p.stockStatus === "OUT_OF_STOCK") {
      return <span className="event-status-badge status-failed">Out of Stock</span>;
    }
    if (p.stockStatus === "LOW_STOCK") {
      return <span className="event-status-badge status-pending">Low Stock</span>;
    }
    return <span className="event-status-badge status-completed">In Stock</span>;
  };

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="brand">
          <span className="brand-mark">
            <IconBox />
          </span>
          <div>
            <div className="brand-name">OrderFlow</div>
            <div className="brand-sub">Admin Inventory</div>
          </div>
        </div>

        <div className="nav-section-label">Inventory</div>
        <nav className="nav-list" aria-label="Admin navigation">
          <button
            type="button"
            className={`nav-item ${activePage === "inventory" ? "active" : ""}`}
            onClick={() => {
              setActivePage("inventory");
              setSidebarOpen(false);
            }}
          >
            <IconLayers />
            Product Catalogue
          </button>
          <button
            type="button"
            className={`nav-item ${activePage === "history" ? "active" : ""}`}
            onClick={() => {
              setActivePage("history");
              setSidebarOpen(false);
            }}
          >
            <IconClock />
            Adjustment History
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-user-name">{user.name}</div>
            <div className="sidebar-user-meta">@{user.username} · Admin</div>
          </div>
          <div className="sidebar-footer-row">
            <IconShield />
            <span>PostgreSQL Inventory</span>
          </div>
          <button type="button" className="sidebar-logout-btn" onClick={onLogout}>
            <IconLogOut />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="main-content consumer-main">
        <header className="page-header">
          <div className="page-header-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label="Toggle navigation menu"
            >
              <IconMenu />
            </button>
            <div>
              <h1 className="page-title">
                {activePage === "history" ? "Stock Adjustment History" : "Inventory Management"}
              </h1>
              <p className="page-subtitle">
                {activePage === "history"
                  ? "Immutable audit trail of admin restocks, deductions, and order restorations."
                  : "Manage product catalogue, stock levels, low-stock alerts, and availability."}
              </p>
            </div>
          </div>

          <div className="header-actions">
            <span className="role-badge role-badge-producer header-role-badge">Admin</span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => loadAll({ isRefresh: true })}
              disabled={refreshing}
            >
              {refreshing ? <span className="spinner spinner-sm" /> : <IconRefresh />}
              Refresh
            </button>
            <button type="button" className="btn btn-primary" onClick={openAddModal}>
              <IconPlus />
              Add Product
            </button>
          </div>
        </header>

        {successMessage && (
          <div className="alert alert-success" role="status">
            <div className="alert-content">{successMessage}</div>
            <button
              type="button"
              className="alert-close"
              onClick={() => setSuccessMessage("")}
            >
              <IconX />
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="alert alert-error" role="alert">
            <div className="alert-content">{errorMessage}</div>
            <button
              type="button"
              className="alert-close"
              onClick={() => setErrorMessage("")}
            >
              <IconX />
            </button>
          </div>
        )}

        {activePage === "inventory" && (
          <>
            <section className="kpi-grid-4">
              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Products</span>
                  <span className="stat-icon">
                    <IconBox />
                  </span>
                </div>
                <div className="stat-value">{summary.totalProducts}</div>
                <div className="stat-meta">
                  {summary.activeProducts} active · {summary.inactiveProducts} inactive
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Units in Stock</span>
                  <span className="stat-icon stat-icon-success">
                    <IconCheckCircle />
                  </span>
                </div>
                <div className="stat-value">{summary.totalStockUnits}</div>
                <div className="stat-meta">Available across catalogue</div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Low Stock Alerts</span>
                  <span className="stat-icon stat-icon-warning">
                    <IconActivity />
                  </span>
                </div>
                <div className="stat-value">{summary.lowStockCount}</div>
                <div className="stat-meta">At or below threshold</div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Out of Stock</span>
                  <span className="stat-icon stat-icon-danger">
                    <IconAlertTriangle />
                  </span>
                </div>
                <div className="stat-value">{summary.outOfStockCount}</div>
                <div className="stat-meta">Zero units remaining</div>
              </div>
            </section>

            <section className="card">
              <div className="card-header feed-header">
                <div>
                  <h2 className="card-title">Product Catalogue</h2>
                  <p className="card-subtitle">
                    {filteredProducts.length} product{filteredProducts.length === 1 ? "" : "s"} shown
                  </p>
                </div>
                <div className="feed-toolbar">
                  <div className="search-input-wrap">
                    <IconSearch />
                    <input
                      type="text"
                      className="search-input feed-search-input"
                      placeholder="Search product name or ID..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <select
                    className="filter-select"
                    value={stockFilter}
                    onChange={(e) => setStockFilter(e.target.value)}
                  >
                    <option value="ALL">All products</option>
                    <option value="IN_STOCK">In Stock</option>
                    <option value="LOW_STOCK">Low Stock</option>
                    <option value="OUT_OF_STOCK">Out of Stock</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="state-box">
                  <div className="spinner" />
                  <p className="state-title">Loading inventory...</p>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="state-box">
                  <p className="state-title">No products found</p>
                  <p className="state-desc">
                    Add your first product to make it available to OrderFlow Producers.
                  </p>
                  <button type="button" className="btn btn-primary" onClick={openAddModal}>
                    <IconPlus />
                    Add Product
                  </button>
                </div>
              ) : (
                <div className="table-wrapper">
                  <table className="orders-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Product</th>
                        <th>Stock</th>
                        <th>Status</th>
                        <th>Updated</th>
                        <th className="th-actions">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProducts.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <span className="order-id-badge">#{p.id}</span>
                          </td>
                          <td>
                            <div className="producer-cell">
                              <span className="producer-cell-name">{p.name}</span>
                              {p.description && (
                                <span className="producer-cell-user">{p.description}</span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className="qty-badge">{p.stockQuantity}</span>
                          </td>
                          <td>{stockBadge(p)}</td>
                          <td className="mono-cell">{formatDateTime(p.updatedAt)}</td>
                          <td className="td-actions">
                            <div className="inv-action-group">
                              <button
                                type="button"
                                className="btn btn-secondary btn-xs"
                                onClick={() => openAdjustModal(p, "INCREASE")}
                              >
                                + / - Stock
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-xs"
                                onClick={() => openEditModal(p)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-xs"
                                onClick={() => handleToggleActive(p)}
                              >
                                {p.active ? "Deactivate" : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {activePage === "history" && (
          <section className="card">
            <div className="card-header feed-header">
              <div>
                <h2 className="card-title">Stock Adjustment Audit Log</h2>
                <p className="card-subtitle">
                  Showing {adjustments.length} recent stock change{adjustments.length === 1 ? "" : "s"}
                </p>
              </div>
              <select
                className="filter-select"
                value={historyProductId}
                onChange={(e) => setHistoryProductId(e.target.value)}
              >
                <option value="">All products</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (#{p.id})
                  </option>
                ))}
              </select>
            </div>

            {adjustments.length === 0 ? (
              <div className="state-box">
                <p className="state-title">No stock adjustments recorded yet</p>
                <p className="state-desc">
                  Initial stock, admin adjustments, order deductions, and restorations appear here.
                </p>
              </div>
            ) : (
              <div className="table-wrapper">
                <table className="orders-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Product</th>
                      <th>Type</th>
                      <th>Delta</th>
                      <th>Stock</th>
                      <th>Actor / Order</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adjustments.map((adj) => (
                      <tr key={adj.id}>
                        <td className="mono-cell">{formatDateTime(adj.createdAt)}</td>
                        <td className="product-name">{adj.productName}</td>
                        <td>
                          <span className="qty-badge">{adj.adjustmentType}</span>
                        </td>
                        <td className={adj.quantityDelta >= 0 ? "text-blue mono-cell" : "text-red mono-cell"}>
                          {adj.quantityDelta >= 0 ? `+${adj.quantityDelta}` : adj.quantityDelta}
                        </td>
                        <td className="mono-cell">
                          {adj.previousStock} → <strong>{adj.newStock}</strong>
                        </td>
                        <td className="mono-cell">
                          {adj.orderId ? `Order #${adj.orderId}` : adj.adjustedByUsername ? `@${adj.adjustedByUsername}` : "System"}
                        </td>
                        <td>{adj.reason || "--"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => !savingProduct && setProductModalOpen(false)}
          role="presentation"
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">
                {editingProduct ? `Edit Product #${editingProduct.id}` : "Add New Product"}
              </h2>
              <button
                type="button"
                className="modal-close"
                disabled={savingProduct}
                onClick={() => setProductModalOpen(false)}
              >
                <IconX />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} noValidate>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label" htmlFor="prod-name">
                    Product Name
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    className={`form-input ${formErrors.name ? "invalid" : ""}`}
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    disabled={savingProduct}
                    autoFocus
                  />
                  {formErrors.name && <span className="form-error">{formErrors.name}</span>}
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="prod-desc">
                    Description
                  </label>
                  <input
                    id="prod-desc"
                    type="text"
                    className="form-input"
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    disabled={savingProduct}
                  />
                </div>

                <div className="auth-row-2">
                  {!editingProduct && (
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-stock">
                        Initial Stock
                      </label>
                      <input
                        id="prod-stock"
                        type="number"
                        min="0"
                        className={`form-input ${formErrors.stockQuantity ? "invalid" : ""}`}
                        value={formStock}
                        onChange={(e) => setFormStock(e.target.value)}
                        disabled={savingProduct}
                      />
                      {formErrors.stockQuantity && (
                        <span className="form-error">{formErrors.stockQuantity}</span>
                      )}
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label" htmlFor="prod-thresh">
                      Low Stock Threshold
                    </label>
                    <input
                      id="prod-thresh"
                      type="number"
                      min="0"
                      className={`form-input ${formErrors.lowStockThreshold ? "invalid" : ""}`}
                      value={formThreshold}
                      onChange={(e) => setFormThreshold(e.target.value)}
                      disabled={savingProduct}
                    />
                    {formErrors.lowStockThreshold && (
                      <span className="form-error">{formErrors.lowStockThreshold}</span>
                    )}
                  </div>
                </div>

                <label className="auth-checkbox-label">
                  <input
                    type="checkbox"
                    className="auth-checkbox"
                    checked={formActive}
                    disabled={savingProduct}
                    onChange={(e) => setFormActive(e.target.checked)}
                  />
                  <span>Active (visible to Producers)</span>
                </label>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={savingProduct}
                  onClick={() => setProductModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingProduct}>
                  {savingProduct ? "Saving..." : editingProduct ? "Save Changes" : "Create Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustModalProduct && (
        <div
          className="modal-overlay"
          onClick={() => !adjustSubmitting && setAdjustModalProduct(null)}
          role="presentation"
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Adjust Stock · {adjustModalProduct.name}</h2>
              <button
                type="button"
                className="modal-close"
                disabled={adjustSubmitting}
                onClick={() => setAdjustModalProduct(null)}
              >
                <IconX />
              </button>
            </div>
            <form onSubmit={handleAdjustSubmit} noValidate>
              <div className="modal-body">
                <p className="card-subtitle">
                  Current stock: <strong>{adjustModalProduct.stockQuantity}</strong> units
                </p>

                {adjustError && (
                  <div className="alert alert-error" role="alert">
                    <div className="alert-content">{adjustError}</div>
                  </div>
                )}

                <div className="auth-row-2">
                  <div className="form-group">
                    <label className="form-label" htmlFor="adj-op">
                      Operation
                    </label>
                    <select
                      id="adj-op"
                      className="form-input"
                      value={adjustOp}
                      disabled={adjustSubmitting}
                      onChange={(e) => setAdjustOp(e.target.value)}
                    >
                      <option value="INCREASE">Increase (+)</option>
                      <option value="DECREASE">Decrease (-)</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="adj-qty">
                      Quantity
                    </label>
                    <input
                      id="adj-qty"
                      type="number"
                      min="1"
                      className="form-input"
                      value={adjustQty}
                      disabled={adjustSubmitting}
                      onChange={(e) => setAdjustQty(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="adj-reason">
                    Reason (optional)
                  </label>
                  <input
                    id="adj-reason"
                    type="text"
                    className="form-input"
                    placeholder="e.g. Warehouse restock or damaged stock write-off"
                    value={adjustReason}
                    disabled={adjustSubmitting}
                    onChange={(e) => setAdjustReason(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={adjustSubmitting}
                  onClick={() => setAdjustModalProduct(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={adjustSubmitting}>
                  {adjustSubmitting ? "Updating..." : "Apply Adjustment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
