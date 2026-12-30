import { useCallback, useEffect, useState } from "react";
import {
  IconActivity,
  IconBox,
  IconDashboard,
  IconLayers,
  IconLogOut,
  IconMenu,
  IconOrders,
  IconPlus,
  IconRefresh,
  IconSettings,
  IconTrash,
  IconX,
} from "../components/Icons.jsx";
import { apiRequest, BACKEND_ORIGIN } from "../lib/api.js";

const BULK_CHUNK_SIZE = 500;
const PAGE_SIZE = 15;

function generateIdempotencyKey(prefix = "ord") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseCsvText(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return [];

  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    // Simple CSV split supporting optional quotes around product names
    const match = raw.match(/^\s*(?:"([^"]*)"|([^,]*))\s*,\s*(?:"([^"]*)"|([^,]*))\s*$/);
    let product = "";
    let qtyRaw = "";
    if (match) {
      product = (match[1] ?? match[2] ?? "").trim();
      qtyRaw = (match[3] ?? match[4] ?? "").trim();
    } else {
      const parts = raw.split(",");
      product = (parts[0] || "").trim();
      qtyRaw = (parts[1] || "").trim();
    }

    // Skip header row if present
    if (
      i === 0 &&
      product.toLowerCase() === "product" &&
      qtyRaw.toLowerCase().startsWith("quant")
    ) {
      continue;
    }

    const parsedQty = qtyRaw === "" ? null : Number(qtyRaw);
    rows.push({
      product,
      quantity: parsedQty !== null && Number.isFinite(parsedQty) ? Math.trunc(parsedQty) : null,
      idempotencyKey: generateIdempotencyKey("csv"),
    });
  }
  return rows;
}

function statusBadgeClass(statusLabel) {
  switch (statusLabel) {
    case "COMPLETED":
      return "status-completed";
    case "PUBLISHED":
      return "status-processed";
    case "PROCESSING":
      return "status-processing";
    case "FAILED":
      return "status-failed";
    default:
      return "status-pending";
  }
}

export default function ProducerDashboard({ user, onLogout, onUnauthorized }) {
  const [activePage, setActivePage] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Paginated orders + stats
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [stats, setStats] = useState({
    totalOrders: 0,
    totalUnits: 0,
    pending: 0,
    published: 0,
    processing: 0,
    completed: 0,
    failed: 0,
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [kafkaStatus, setKafkaStatus] = useState({
    state: "unverified",
    label: "Unverified",
    detail: "Checking broker connection...",
    broker: "localhost:9092",
    topic: "orders",
    lastSentMessage: null,
  });

  const [errorMessage, setErrorMessage] = useState("");
  const [warningMessage, setWarningMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Single order modal (catalogue-driven)
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [quantityInput, setQuantityInput] = useState("1");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);

  // Bulk order state
  const [bulkMode, setBulkMode] = useState("manual"); // manual | csv
  const [manualRows, setManualRows] = useState([
    { id: 1, productId: "", quantity: "1" },
    { id: 2, productId: "", quantity: "1" },
  ]);
  const [csvFileName, setCsvFileName] = useState("");
  const [csvRows, setCsvRows] = useState([]);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ sent: 0, total: 0 });
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkResultTab, setBulkResultTab] = useState("accepted");

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(""), 5000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  const fetchKafkaStatus = useCallback(async () => {
    try {
      const data = await apiRequest("/orders/kafka-status");
      if (data.connected && data.topicExists) {
        setKafkaStatus({
          state: "connected",
          label: "Connected",
          detail: `Verified broker (${data.broker}) · topic '${data.topic}' ready`,
          broker: data.broker,
          topic: data.topic,
          lastSentMessage: data.lastSentMessage || null,
        });
      } else if (data.connected && !data.topicExists) {
        setKafkaStatus({
          state: "unverified",
          label: "Topic Missing",
          detail: `Broker reachable, but topic '${data.topic}' not created yet`,
          broker: data.broker,
          topic: data.topic,
          lastSentMessage: data.lastSentMessage || null,
        });
      } else {
        setKafkaStatus({
          state: "disconnected",
          label: "Disconnected",
          detail: `Kafka broker unreachable at ${data.broker}`,
          broker: data.broker,
          topic: data.topic,
          lastSentMessage: data.lastSentMessage || null,
        });
      }
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized();
        return;
      }
      setKafkaStatus((prev) => ({
        ...prev,
        state: "unverified",
        label: "Unverified",
        detail: "Could not verify Kafka producer status from backend",
      }));
    }
  }, [onUnauthorized]);

  const fetchOrdersAndStats = useCallback(
    async ({ isRefresh = false, targetPage = page } = {}) => {
      if (isRefresh) {
        setRefreshing(true);
      }
      setErrorMessage("");

      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          size: String(PAGE_SIZE),
        });
        if (statusFilter) params.set("status", statusFilter);
        if (searchQuery.trim()) params.set("search", searchQuery.trim());

        const [paged, statsData, prodList] = await Promise.all([
          apiRequest(`/orders/paged?${params.toString()}`),
          apiRequest("/orders/stats"),
          apiRequest("/api/products").catch(() => []),
        ]);

        if (paged) {
          setOrders(Array.isArray(paged.content) ? paged.content : []);
          setPage(paged.page ?? 0);
          setTotalPages(paged.totalPages ?? 0);
          setTotalElements(paged.totalElements ?? 0);
        }
        if (statsData) {
          setStats(statsData);
        }
        if (Array.isArray(prodList)) {
          setProducts(prodList);
        }
      } catch (err) {
        if (err.status === 401) {
          onUnauthorized();
          return;
        }
        setErrorMessage(
          `Unable to reach the backend at ${BACKEND_ORIGIN}/orders. (${err.message})`
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [page, statusFilter, searchQuery, onUnauthorized]
  );

  useEffect(() => {
    fetchOrdersAndStats({ targetPage: page });
  }, [fetchOrdersAndStats, page]);

  useEffect(() => {
    fetchKafkaStatus();
  }, [fetchKafkaStatus]);

  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !submitting) {
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [modalOpen, submitting]);

  const handleRefresh = async () => {
    await Promise.all([fetchOrdersAndStats({ isRefresh: true }), fetchKafkaStatus()]);
  };

  const formatDateTime = (iso) => {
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
  };

  const selectedProduct = products.find((p) => String(p.id) === String(selectedProductId)) || null;

  const openCreateModal = async () => {
    setFormErrors({});
    setQuantityInput("1");
    setIdempotencyKey(generateIdempotencyKey("ord"));
    setModalOpen(true);

    try {
      const fresh = await apiRequest("/api/products");
      if (Array.isArray(fresh)) {
        setProducts(fresh);
        const firstInStock = fresh.find((p) => p.stockQuantity > 0) || fresh[0];
        setSelectedProductId(firstInStock ? String(firstInStock.id) : "");
      }
    } catch {
      const firstInStock = products.find((p) => p.stockQuantity > 0) || products[0];
      setSelectedProductId(firstInStock ? String(firstInStock.id) : "");
    }
  };

  const closeCreateModal = () => {
    if (submitting) return;
    setModalOpen(false);
    setFormErrors({});
  };

  const validateForm = () => {
    const errors = {};
    if (!selectedProduct) {
      errors.productId = "Please select a product from the catalogue.";
      return errors;
    }
    if (selectedProduct.stockQuantity <= 0) {
      errors.productId = `"${selectedProduct.name}" is Out of Stock.`;
      return errors;
    }
    const parsedQty = Number(quantityInput);
    if (!quantityInput.toString().trim() || !Number.isInteger(parsedQty) || parsedQty < 1) {
      errors.quantity = "Quantity must be a whole number of at least 1.";
    } else if (parsedQty > selectedProduct.stockQuantity) {
      errors.quantity = `Only ${selectedProduct.stockQuantity} units available in stock.`;
    }
    return errors;
  };

  const handleCreateOrder = async (event) => {
    event.preventDefault();
    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSubmitting(true);
    setErrorMessage("");
    setWarningMessage("");

    try {
      const payload = await apiRequest("/orders", {
        method: "POST",
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {},
        body: JSON.stringify({
          productId: selectedProduct.id,
          product: selectedProduct.name,
          quantity: Number(quantityInput),
          idempotencyKey: idempotencyKey || undefined,
        }),
      });

      setModalOpen(false);
      setSuccessMessage(
        `Order #${payload.id} (${payload.product} x ${payload.quantity}) reserved stock & saved (${payload.status}).`
      );

      await fetchOrdersAndStats({ targetPage: 0, isRefresh: true });
      setTimeout(() => {
        fetchOrdersAndStats({ targetPage: 0, isRefresh: true });
        fetchKafkaStatus();
      }, 1500);
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized();
        return;
      }
      setFormErrors({ submit: err.message || "Could not create order." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async (id) => {
    setCancellingId(id);
    setErrorMessage("");
    try {
      const res = await apiRequest(`/orders/${id}/cancel`, { method: "POST" });
      await fetchOrdersAndStats({ isRefresh: true });
      setSuccessMessage(
        `Order #${res.id} cancelled and ${res.quantity} unit(s) restored to inventory.`
      );
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMessage(`Could not cancel order #${id}: ${err.message}`);
    } finally {
      setCancellingId(null);
    }
  };

  const handleDeleteOrder = async (id) => {
    setDeletingId(id);
    setErrorMessage("");

    try {
      await apiRequest(`/orders/${id}`, { method: "DELETE" });
      await fetchOrdersAndStats({ isRefresh: true });
      setSuccessMessage(`Order #${id} deleted successfully.`);
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMessage(`Could not delete order #${id}: ${err.message}`);
    } finally {
      setDeletingId(null);
    }
  };

  // Manual bulk row helpers
  const addManualRow = () => {
    setManualRows((prev) => [
      ...prev,
      { id: Date.now() + Math.random(), productId: "", quantity: "1" },
    ]);
  };

  const removeManualRow = (rowId) => {
    setManualRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.id !== rowId)));
  };

  const updateManualRow = (rowId, field, value) => {
    setManualRows((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, [field]: value } : r))
    );
  };

  const handleCsvFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const text = await file.text();
    const parsed = parseCsvText(text);
    setCsvRows(parsed);
    setBulkResult(null);
  };

  const downloadSampleCsv = () => {
    const sampleRows =
      products.length > 0
        ? products.slice(0, 3).map((p) => `${p.name},1`).join("\n")
        : "Laptop Pro 16,2\nMechanical Keyboard,5\nUSB-C Dock,3";
    const sample = `product,quantity\n${sampleRows}\n`;
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample_orders.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkSubmit = async () => {
    setErrorMessage("");
    setWarningMessage("");

    const items =
      bulkMode === "csv"
        ? csvRows
        : manualRows
            .filter((r) => String(r.productId).trim() !== "" || String(r.quantity).trim() !== "")
            .map((r) => {
              const matched = products.find((p) => String(p.id) === String(r.productId));
              return {
                productId: matched ? matched.id : null,
                product: matched ? matched.name : "",
                quantity: r.quantity === "" ? null : Number(r.quantity),
                idempotencyKey: generateIdempotencyKey("bulk"),
              };
            });

    if (items.length === 0) {
      setErrorMessage("Add at least one order or upload a non-empty CSV file.");
      return;
    }

    setBulkSubmitting(true);
    setBulkProgress({ sent: 0, total: items.length });
    const aggregate = {
      total: items.length,
      acceptedCount: 0,
      duplicateCount: 0,
      rejectedCount: 0,
      accepted: [],
      rejected: [],
    };

    try {
      for (let offset = 0; offset < items.length; offset += BULK_CHUNK_SIZE) {
        const chunk = items.slice(offset, offset + BULK_CHUNK_SIZE);
        const res = await apiRequest("/orders/bulk", {
          method: "POST",
          body: JSON.stringify({
            batchId: generateIdempotencyKey("batch"),
            orders: chunk,
          }),
        });

        aggregate.acceptedCount += res.acceptedCount || 0;
        aggregate.duplicateCount += res.duplicateCount || 0;
        aggregate.rejectedCount += res.rejectedCount || 0;

        if (Array.isArray(res.accepted)) {
          aggregate.accepted.push(...res.accepted);
        }
        if (Array.isArray(res.rejected)) {
          aggregate.rejected.push(
            ...res.rejected.map((rej) => ({
              ...rej,
              index: rej.index + offset + 1,
            }))
          );
        }

        setBulkProgress({
          sent: Math.min(items.length, offset + chunk.length),
          total: items.length,
        });
      }

      setBulkResult(aggregate);
      setBulkResultTab(aggregate.rejectedCount > 0 && aggregate.acceptedCount === 0 ? "rejected" : "accepted");

      if (aggregate.acceptedCount > 0) {
        setSuccessMessage(
          `Bulk submission processed: ${aggregate.acceptedCount} accepted, ${aggregate.rejectedCount} rejected.`
        );
      } else {
        setWarningMessage(
          `Bulk submission completed with 0 accepted and ${aggregate.rejectedCount} rejected orders.`
        );
      }

      await fetchOrdersAndStats({ targetPage: 0, isRefresh: true });
      setTimeout(() => {
        fetchOrdersAndStats({ targetPage: 0, isRefresh: true });
        fetchKafkaStatus();
      }, 1500);
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMessage(`Bulk submission failed: ${err.message}`);
    } finally {
      setBulkSubmitting(false);
    }
  };

  const navigate = (nextPage) => {
    setActivePage(nextPage);
    setSidebarOpen(false);
  };

  const headerMeta = {
    dashboard: {
      title: "Producer Dashboard",
      subtitle: "Create single or bulk orders and publish reliably via PostgreSQL outbox + Kafka.",
    },
    orders: {
      title: "Orders",
      subtitle: "Paginated, searchable history of orders owned by your account.",
    },
    bulk: {
      title: "Bulk Order Submission",
      subtitle: "Submit multiple orders manually or upload a CSV file with per-row validation.",
    },
    settings: {
      title: "Settings",
      subtitle: "Review backend API, PostgreSQL persistence, and Kafka producer configuration.",
    },
  }[activePage];

  const kafkaStatusClass =
    kafkaStatus.state === "connected"
      ? "status-connected"
      : kafkaStatus.state === "disconnected"
      ? "status-disconnected"
      : "status-unverified";

  const renderOrdersTable = ({ showSearch = false } = {}) => (
    <section className="card">
      <div className="card-header feed-header">
        <div>
          <h2 className="card-title">Orders</h2>
          <p className="card-subtitle">
            {loading
              ? "Loading orders from PostgreSQL..."
              : `${totalElements} total ${totalElements === 1 ? "order" : "orders"}`}
          </p>
        </div>

        {showSearch && (
          <div className="feed-toolbar">
            <input
              type="text"
              className="search-input"
              placeholder="Search ID or product..."
              value={searchQuery}
              onChange={(e) => {
                setPage(0);
                setSearchQuery(e.target.value);
              }}
            />
            <select
              className="filter-select"
              value={statusFilter}
              aria-label="Filter by order status"
              onChange={(e) => {
                setPage(0);
                setStatusFilter(e.target.value);
              }}
            >
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="PUBLISHED">Published</option>
              <option value="PROCESSING">Processing</option>
              <option value="COMPLETED">Completed</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="state-box">
          <div className="spinner" />
          <p className="state-title">Loading orders...</p>
          <p className="state-desc">Fetching latest records from {BACKEND_ORIGIN}/orders/paged</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="state-box">
          <p className="state-title">
            {searchQuery.trim() || statusFilter
              ? "No matching orders found"
              : "No orders available"}
          </p>
          <p className="state-desc">
            {searchQuery.trim() || statusFilter
              ? "Try clearing your search or status filter."
              : "Create a single order or upload a bulk CSV to publish events to Kafka."}
          </p>
          {!(searchQuery.trim() || statusFilter) && (
            <div className="empty-cta-row">
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <IconPlus />
                Create Order
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => navigate("bulk")}>
                <IconLayers />
                Bulk Upload
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="table-wrapper">
            <table className="orders-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Product</th>
                  <th>Quantity</th>
                  <th>Status</th>
                  <th>Kafka Offset</th>
                  <th>Created</th>
                  <th className="th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const statusLabel = order.status || "PENDING";
                  return (
                    <tr key={order.id}>
                      <td>
                        <span className="order-id-badge">#{order.id}</span>
                      </td>
                      <td>
                        <span className="product-name">{order.product}</span>
                      </td>
                      <td>
                        <span className="qty-badge">{order.quantity}</span>
                      </td>
                      <td>
                        <span
                          className={`event-status-badge ${statusBadgeClass(statusLabel)}`}
                          title={order.kafkaError || ""}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="mono-cell">
                        {order.kafkaOffset != null
                          ? `p${order.kafkaPartition ?? 0} @${order.kafkaOffset}`
                          : "--"}
                      </td>
                      <td className="mono-cell">{formatDateTime(order.createdAt)}</td>
                      <td className="td-actions">
                        <div className="inv-action-group">
                          {order.status !== "COMPLETED" && order.status !== "CANCELLED" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-xs"
                              disabled={cancellingId === order.id}
                              onClick={() => handleCancelOrder(order.id)}
                            >
                              {cancellingId === order.id ? "Cancelling..." : "Cancel"}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger-ghost"
                            disabled={deletingId === order.id}
                            onClick={() => handleDeleteOrder(order.id)}
                          >
                            <IconTrash />
                            {deletingId === order.id ? "Deleting..." : "Delete"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="pagination-bar">
              <span className="pagination-info">
                Page {page + 1} of {totalPages} ({totalElements} orders)
              </span>
              <div className="pagination-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={page === 0 || refreshing}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={page + 1 >= totalPages || refreshing}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );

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
            <div className="brand-sub">Producer Portal</div>
          </div>
        </div>

        <div className="nav-section-label">Menu</div>
        <nav className="nav-list" aria-label="Producer navigation">
          <button
            type="button"
            className={`nav-item ${activePage === "dashboard" ? "active" : ""}`}
            onClick={() => navigate("dashboard")}
          >
            <IconDashboard />
            Dashboard
          </button>
          <button
            type="button"
            className={`nav-item ${activePage === "orders" ? "active" : ""}`}
            onClick={() => navigate("orders")}
          >
            <IconOrders />
            Orders
          </button>
          <button
            type="button"
            className={`nav-item ${activePage === "bulk" ? "active" : ""}`}
            onClick={() => navigate("bulk")}
          >
            <IconLayers />
            Bulk Orders
          </button>
          <button
            type="button"
            className={`nav-item ${activePage === "settings" ? "active" : ""}`}
            onClick={() => navigate("settings")}
          >
            <IconSettings />
            Settings
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-user-name">{user.name}</div>
            <div className="sidebar-user-meta">@{user.username} · Producer</div>
          </div>
          <div className="sidebar-footer-row">
            <span
              className="status-dot"
              style={{
                backgroundColor:
                  kafkaStatus.state === "connected"
                    ? "#22c55e"
                    : kafkaStatus.state === "disconnected"
                    ? "#ef4444"
                    : "#f59e0b",
              }}
            />
            <span>Kafka: {kafkaStatus.label}</span>
          </div>
          <button type="button" className="sidebar-logout-btn" onClick={onLogout}>
            <IconLogOut />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="main-content">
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
              <h1 className="page-title">{headerMeta.title}</h1>
              <p className="page-subtitle">{headerMeta.subtitle}</p>
            </div>
          </div>

          <div className="header-actions">
            <span className="role-badge role-badge-producer header-role-badge">
              Producer
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleRefresh}
              disabled={refreshing || loading}
            >
              {refreshing ? <span className="spinner spinner-sm" /> : <IconRefresh />}
              Refresh
            </button>
            {activePage !== "settings" && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate("bulk")}
                >
                  <IconLayers />
                  Bulk Upload
                </button>
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <IconPlus />
                  Create Order
                </button>
              </>
            )}
          </div>
        </header>

        {successMessage && (
          <div className="alert alert-success" role="status">
            <div className="alert-content">{successMessage}</div>
            <button
              type="button"
              className="alert-close"
              onClick={() => setSuccessMessage("")}
              aria-label="Dismiss success message"
            >
              x
            </button>
          </div>
        )}

        {warningMessage && (
          <div className="alert alert-warning" role="alert">
            <div className="alert-content">{warningMessage}</div>
            <button
              type="button"
              className="alert-close"
              onClick={() => setWarningMessage("")}
              aria-label="Dismiss warning message"
            >
              x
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
              aria-label="Dismiss error message"
            >
              x
            </button>
          </div>
        )}

        {activePage === "dashboard" && (
          <>
            <section className="stats-grid" aria-label="Dashboard statistics">
              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Orders</span>
                  <span className="stat-icon">
                    <IconOrders />
                  </span>
                </div>
                <div className="stat-value">{loading ? "--" : stats.totalOrders}</div>
                <div className="stat-meta">
                  Completed: {stats.completed} · Pending/Pub: {stats.pending + stats.published} · Failed: {stats.failed}
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Units</span>
                  <span className="stat-icon">
                    <IconLayers />
                  </span>
                </div>
                <div className="stat-value">{loading ? "--" : stats.totalUnits}</div>
                <div className="stat-meta">Combined quantity across @{user.username}</div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Kafka Producer Status</span>
                  <span className="stat-icon">
                    <IconActivity />
                  </span>
                </div>
                <div>
                  <span className={`status-pill ${kafkaStatusClass}`}>
                    <span className="status-dot" />
                    {kafkaStatus.label}
                  </span>
                </div>
                <div className="stat-meta">{kafkaStatus.detail}</div>
              </div>
            </section>

            {renderOrdersTable({ showSearch: false })}
          </>
        )}

        {activePage === "orders" && renderOrdersTable({ showSearch: true })}

        {activePage === "bulk" && (
          <div className="bulk-stack">
            <section className="card">
              <div className="card-header feed-header">
                <div>
                  <h2 className="card-title">Submit Bulk Orders</h2>
                  <p className="card-subtitle">
                    Valid rows are saved atomically in PostgreSQL and published asynchronously via Kafka outbox.
                  </p>
                </div>
                <div className="bulk-mode-tabs">
                  <button
                    type="button"
                    className={`btn btn-xs ${bulkMode === "manual" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setBulkMode("manual")}
                    disabled={bulkSubmitting}
                  >
                    Manual Entry
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs ${bulkMode === "csv" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setBulkMode("csv")}
                    disabled={bulkSubmitting}
                  >
                    CSV Upload
                  </button>
                </div>
              </div>

              <div className="card-body-pad">
                {bulkMode === "manual" ? (
                  <div className="bulk-manual-wrap">
                    <div className="bulk-manual-list">
                      {manualRows.map((row, idx) => (
                        <div className="bulk-manual-row" key={row.id}>
                          <span className="bulk-row-num">#{idx + 1}</span>
                          <select
                            className="form-input"
                            value={row.productId}
                            disabled={bulkSubmitting}
                            onChange={(e) => updateManualRow(row.id, "productId", e.target.value)}
                          >
                            <option value="">Select active product...</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} — {p.stockQuantity <= 0 ? "Out of Stock" : `${p.stockQuantity} available`}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            className="form-input bulk-qty-input"
                            placeholder="Qty"
                            min="1"
                            value={row.quantity}
                            disabled={bulkSubmitting}
                            onChange={(e) => updateManualRow(row.id, "quantity", e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-danger-ghost"
                            disabled={bulkSubmitting || manualRows.length <= 1}
                            onClick={() => removeManualRow(row.id)}
                          >
                            <IconTrash />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="bulk-actions-row">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={bulkSubmitting}
                        onClick={addManualRow}
                      >
                        <IconPlus />
                        Add Row
                      </button>

                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={bulkSubmitting}
                        onClick={handleBulkSubmit}
                      >
                        {bulkSubmitting && <span className="spinner spinner-sm spinner-light" />}
                        {bulkSubmitting ? "Submitting..." : "Submit Bulk Orders"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bulk-csv-wrap">
                    <div className="csv-dropzone">
                      <input
                        id="csv-file-input"
                        type="file"
                        accept=".csv,text/csv"
                        onChange={handleCsvFileChange}
                        disabled={bulkSubmitting}
                      />
                      <p className="csv-hint">
                        Format: <code>product,quantity</code> (optional header row). Supports thousands of rows in chunked batches.
                      </p>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={downloadSampleCsv}
                      >
                        Download Sample CSV
                      </button>
                    </div>

                    {csvFileName && (
                      <div className="csv-summary-bar">
                        <span>
                          File: <strong>{csvFileName}</strong> ({csvRows.length} rows parsed)
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={bulkSubmitting || csvRows.length === 0}
                          onClick={handleBulkSubmit}
                        >
                          {bulkSubmitting && <span className="spinner spinner-sm spinner-light" />}
                          {bulkSubmitting
                            ? `Uploading (${bulkProgress.sent}/${bulkProgress.total})...`
                            : `Upload ${csvRows.length} Orders`}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {bulkSubmitting && bulkProgress.total > 0 && (
                  <div className="bulk-progress-wrap">
                    <div className="bulk-progress-label">
                      <span>Submitting orders to PostgreSQL & Kafka outbox...</span>
                      <span>
                        {bulkProgress.sent} / {bulkProgress.total} (
                        {Math.round((bulkProgress.sent / bulkProgress.total) * 100)}%)
                      </span>
                    </div>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{
                          width: `${Math.round((bulkProgress.sent / bulkProgress.total) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>

            {bulkResult && (
              <section className="card">
                <div className="card-header feed-header">
                  <div>
                    <h2 className="card-title">Bulk Submission Summary</h2>
                    <p className="card-subtitle">
                      Total: {bulkResult.total} · Accepted: {bulkResult.acceptedCount} · Rejected:{" "}
                      {bulkResult.rejectedCount}
                      {bulkResult.duplicateCount > 0
                        ? ` · Duplicates replayed: ${bulkResult.duplicateCount}`
                        : ""}
                    </p>
                  </div>
                  <div className="bulk-mode-tabs">
                    <button
                      type="button"
                      className={`btn btn-xs ${bulkResultTab === "accepted" ? "btn-primary" : "btn-secondary"}`}
                      onClick={() => setBulkResultTab("accepted")}
                    >
                      Accepted ({bulkResult.acceptedCount})
                    </button>
                    <button
                      type="button"
                      className={`btn btn-xs ${bulkResultTab === "rejected" ? "btn-primary" : "btn-secondary"}`}
                      onClick={() => setBulkResultTab("rejected")}
                    >
                      Rejected ({bulkResult.rejectedCount})
                    </button>
                  </div>
                </div>

                {bulkResultTab === "accepted" ? (
                  bulkResult.accepted.length === 0 ? (
                    <div className="state-box">
                      <p className="state-title">No accepted orders</p>
                    </div>
                  ) : (
                    <div className="table-wrapper">
                      <table className="orders-table">
                        <thead>
                          <tr>
                            <th>Order ID</th>
                            <th>Product</th>
                            <th>Quantity</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bulkResult.accepted.slice(0, 100).map((item) => (
                            <tr key={item.id}>
                              <td>
                                <span className="order-id-badge">#{item.id}</span>
                              </td>
                              <td className="product-name">{item.product}</td>
                              <td>
                                <span className="qty-badge">{item.quantity}</span>
                              </td>
                              <td>
                                <span
                                  className={`event-status-badge ${statusBadgeClass(item.status)}`}
                                >
                                  {item.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : bulkResult.rejected.length === 0 ? (
                  <div className="state-box">
                    <p className="state-title">No rejected orders</p>
                    <p className="state-desc">All submitted rows passed validation.</p>
                  </div>
                ) : (
                  <div className="table-wrapper">
                    <table className="orders-table">
                      <thead>
                        <tr>
                          <th>Row</th>
                          <th>Product</th>
                          <th>Quantity</th>
                          <th>Rejection Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bulkResult.rejected.slice(0, 200).map((rej, idx) => (
                          <tr key={`${rej.index}-${idx}`}>
                            <td className="mono-cell">Row {rej.index}</td>
                            <td>{rej.product || "(empty)"}</td>
                            <td className="mono-cell">{rej.quantity ?? "--"}</td>
                            <td className="form-error">{rej.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {activePage === "settings" && (
          <section className="settings-grid">
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Authenticated Account</h2>
              </div>
              <div className="settings-body">
                <div className="kv-row">
                  <span className="kv-key">Name</span>
                  <span className="kv-value">{user.name}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Username</span>
                  <span className="kv-value">{user.username}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Email</span>
                  <span className="kv-value">{user.email}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Role</span>
                  <span className="kv-value">{user.role}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Sign-In Provider</span>
                  <span className="kv-value">{user.provider}</span>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Apache Kafka Producer</h2>
              </div>
              <div className="settings-body">
                <div className="kv-row">
                  <span className="kv-key">Bootstrap Server</span>
                  <span className="kv-value">{kafkaStatus.broker}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Topic Name</span>
                  <span className="kv-value">{kafkaStatus.topic}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Verified Status</span>
                  <span className={`status-pill ${kafkaStatusClass}`}>
                    <span className="status-dot" />
                    {kafkaStatus.label}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Last Published Event</span>
                  <span className="kv-value">
                    {kafkaStatus.lastSentMessage || "None sent yet"}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {modalOpen && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-order-title"
          onClick={closeCreateModal}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" id="create-order-title">
                Create Order
              </h2>
              <button
                type="button"
                className="modal-close"
                onClick={closeCreateModal}
                disabled={submitting}
                aria-label="Close modal"
              >
                <IconX />
              </button>
            </div>

            <form onSubmit={handleCreateOrder} noValidate>
              <div className="modal-body">
                {formErrors.submit && (
                  <div className="alert alert-error" role="alert">
                    <div className="alert-content">{formErrors.submit}</div>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" htmlFor="product-select">
                    Product Catalogue
                  </label>
                  {products.length === 0 ? (
                    <div className="info-banner">
                      No active products are currently available in inventory. Ask an Administrator to add stock.
                    </div>
                  ) : (
                    <select
                      id="product-select"
                      className={`form-input ${formErrors.productId ? "invalid" : ""}`}
                      value={selectedProductId}
                      onChange={(e) => {
                        setSelectedProductId(e.target.value);
                        setFormErrors({});
                      }}
                      disabled={submitting}
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.stockQuantity <= 0 ? "Out of Stock" : `${p.stockQuantity} in stock`})
                        </option>
                      ))}
                    </select>
                  )}
                  {selectedProduct && (
                    <div className="product-stock-meta">
                      {selectedProduct.stockQuantity <= 0 ? (
                        <span className="event-status-badge status-failed">Out of Stock</span>
                      ) : selectedProduct.stockStatus === "LOW_STOCK" ? (
                        <span className="event-status-badge status-pending">
                          Low Stock · {selectedProduct.stockQuantity} available
                        </span>
                      ) : (
                        <span className="event-status-badge status-completed">
                          {selectedProduct.stockQuantity} available
                        </span>
                      )}
                      {selectedProduct.description && (
                        <span className="form-hint">{selectedProduct.description}</span>
                      )}
                    </div>
                  )}
                  {formErrors.productId && (
                    <span className="form-error">{formErrors.productId}</span>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="quantity-input">
                    Quantity
                  </label>
                  <div className="qty-stepper">
                    <button
                      type="button"
                      className="btn btn-secondary qty-step-btn"
                      disabled={submitting || !selectedProduct || Number(quantityInput) <= 1}
                      onClick={() => {
                        const next = Math.max(1, (Number(quantityInput) || 1) - 1);
                        setQuantityInput(String(next));
                        if (formErrors.quantity) {
                          setFormErrors((prev) => ({ ...prev, quantity: undefined }));
                        }
                      }}
                      aria-label="Decrease quantity"
                    >
                      -
                    </button>
                    <input
                      id="quantity-input"
                      type="number"
                      min="1"
                      max={selectedProduct ? Math.max(1, selectedProduct.stockQuantity) : undefined}
                      step="1"
                      className={`form-input qty-step-input ${formErrors.quantity ? "invalid" : ""}`}
                      value={quantityInput}
                      onChange={(e) => {
                        setQuantityInput(e.target.value);
                        if (formErrors.quantity) {
                          setFormErrors((prev) => ({ ...prev, quantity: undefined }));
                        }
                      }}
                      disabled={submitting || !selectedProduct || selectedProduct.stockQuantity <= 0}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary qty-step-btn"
                      disabled={
                        submitting ||
                        !selectedProduct ||
                        selectedProduct.stockQuantity <= 0 ||
                        Number(quantityInput) >= selectedProduct.stockQuantity
                      }
                      onClick={() => {
                        const maxQty = selectedProduct ? selectedProduct.stockQuantity : 1;
                        const next = Math.min(maxQty, (Number(quantityInput) || 0) + 1);
                        setQuantityInput(String(next));
                        if (formErrors.quantity) {
                          setFormErrors((prev) => ({ ...prev, quantity: undefined }));
                        }
                      }}
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>
                  {formErrors.quantity && (
                    <span className="form-error">{formErrors.quantity}</span>
                  )}
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closeCreateModal}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={
                    submitting ||
                    !selectedProduct ||
                    selectedProduct.stockQuantity <= 0
                  }
                >
                  {submitting && <span className="spinner spinner-sm spinner-light" />}
                  {submitting ? "Submitting..." : "Submit Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
