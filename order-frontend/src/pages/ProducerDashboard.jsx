import { useCallback, useEffect, useMemo, useState } from "react";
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

export default function ProducerDashboard({ user, onLogout, onUnauthorized }) {
  const [activePage, setActivePage] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");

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

  const [modalOpen, setModalOpen] = useState(false);
  const [productInput, setProductInput] = useState("");
  const [quantityInput, setQuantityInput] = useState("1");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(""), 4500);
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
      setKafkaStatus({
        state: "unverified",
        label: "Unverified",
        detail: "Could not verify Kafka producer status from backend",
        broker: "localhost:9092",
        topic: "orders",
        lastSentMessage: null,
      });
    }
  }, [onUnauthorized]);

  const fetchOrders = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage("");

      try {
        const data = await apiRequest("/orders");
        setOrders(Array.isArray(data) ? data : []);
      } catch (err) {
        if (err.status === 401) {
          onUnauthorized();
          return;
        }
        setErrorMessage(
          `Unable to reach the backend at ${BACKEND_ORIGIN}/orders. Make sure Spring Boot is running. (${err.message})`
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUnauthorized]
  );

  useEffect(() => {
    fetchOrders();
    fetchKafkaStatus();
  }, [fetchOrders, fetchKafkaStatus]);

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
    await Promise.all([fetchOrders({ isRefresh: true }), fetchKafkaStatus()]);
  };

  const generateRequestKey = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

  const openCreateModal = () => {
    setProductInput("");
    setQuantityInput("1");
    setIdempotencyKey(generateRequestKey());
    setFormErrors({});
    setModalOpen(true);
  };

  const closeCreateModal = () => {
    if (submitting) return;
    setModalOpen(false);
    setFormErrors({});
  };

  const validateForm = () => {
    const errors = {};
    if (!productInput.trim()) {
      errors.product = "Please enter a product name.";
    }
    const parsedQty = Number(quantityInput);
    if (!quantityInput.toString().trim() || !Number.isInteger(parsedQty) || parsedQty < 1) {
      errors.quantity = "Quantity must be a whole number of at least 1.";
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
          product: productInput.trim(),
          quantity: Number(quantityInput),
          idempotencyKey: idempotencyKey || undefined,
        }),
      });

      setOrders((prev) => {
        const exists = prev.some((item) => item.id === payload.id);
        if (exists) {
          return prev.map((item) => (item.id === payload.id ? payload : item));
        }
        return [payload, ...prev];
      });
      setModalOpen(false);

      if (payload.kafkaDelivered) {
        const meta =
          payload.kafkaPartition != null && payload.kafkaOffset != null
            ? ` (topic '${payload.kafkaTopic || "orders"}', p${payload.kafkaPartition} @${payload.kafkaOffset})`
            : "";
        setSuccessMessage(
          `Order #${payload.id} (${payload.product} x ${payload.quantity}) saved and confirmed delivered to Kafka${meta}.`
        );
      } else {
        const reason = payload.kafkaError ? ` Reason: ${payload.kafkaError}` : "";
        setWarningMessage(
          `Order #${payload.id} (${payload.product} x ${payload.quantity}) was saved to the database with status ${payload.status}, but Kafka delivery was NOT confirmed.${reason}`
        );
      }

      setTimeout(() => {
        fetchKafkaStatus();
      }, 600);
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMessage(`Could not create order: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOrder = async (id) => {
    setDeletingId(id);
    setErrorMessage("");

    try {
      await apiRequest(`/orders/${id}`, { method: "DELETE" });
      await fetchOrders({ isRefresh: true });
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

  const totalOrders = orders.length;
  const totalUnits = useMemo(
    () => orders.reduce((sum, order) => sum + (Number(order.quantity) || 0), 0),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return orders;
    return orders.filter(
      (order) =>
        String(order.id).includes(query) ||
        String(order.product || "").toLowerCase().includes(query)
    );
  }, [orders, searchQuery]);

  const navigate = (page) => {
    setActivePage(page);
    setSidebarOpen(false);
  };

  const headerMeta = {
    dashboard: {
      title: "Producer Dashboard",
      subtitle: "Create orders and publish events to the Kafka orders topic.",
    },
    orders: {
      title: "Orders",
      subtitle: "View, search, create, and remove customer orders.",
    },
    settings: {
      title: "Settings",
      subtitle: "Review backend API and Apache Kafka producer configuration.",
    },
  }[activePage];

  const kafkaStatusClass =
    kafkaStatus.state === "connected"
      ? "status-connected"
      : kafkaStatus.state === "disconnected"
      ? "status-disconnected"
      : "status-unverified";

  const renderOrdersTable = ({ showSearch = false } = {}) => {
    const rows = showSearch ? filteredOrders : orders;

    return (
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Orders</h2>
            <p className="card-subtitle">
              {loading
                ? "Loading orders from Spring Boot..."
                : `${rows.length} ${rows.length === 1 ? "order" : "orders"} displayed`}
            </p>
          </div>
          {showSearch && (
            <input
              type="text"
              className="search-input"
              placeholder="Search by ID or product..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          )}
        </div>

        {loading ? (
          <div className="state-box">
            <div className="spinner" />
            <p className="state-title">Loading orders...</p>
            <p className="state-desc">Fetching latest records from {BACKEND_ORIGIN}/orders</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="state-box">
            <p className="state-title">
              {showSearch && searchQuery.trim()
                ? "No matching orders found"
                : "No orders available"}
            </p>
            <p className="state-desc">
              {showSearch && searchQuery.trim()
                ? "Try clearing your search filter."
                : "Create your first order to publish an event to Kafka."}
            </p>
            {!(showSearch && searchQuery.trim()) && (
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <IconPlus />
                Create Order
              </button>
            )}
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="orders-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Product</th>
                  <th>Quantity</th>
                  <th>Kafka Status</th>
                  <th>Created</th>
                  <th className="th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => {
                  const statusLabel = order.status || "PENDING";
                  const badgeClass =
                    statusLabel === "PUBLISHED"
                      ? "status-processed"
                      : statusLabel === "FAILED"
                      ? "status-failed"
                      : "status-pending";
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
                          className={`event-status-badge ${badgeClass}`}
                          title={
                            order.kafkaError ||
                            (order.kafkaOffset != null
                              ? `${order.kafkaTopic || "orders"} p${order.kafkaPartition} @${order.kafkaOffset}`
                              : "")
                          }
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="mono-cell">{formatDateTime(order.createdAt)}</td>
                      <td className="td-actions">
                        <button
                          type="button"
                          className="btn btn-danger-ghost"
                          disabled={deletingId === order.id}
                          onClick={() => handleDeleteOrder(order.id)}
                        >
                          <IconTrash />
                          {deletingId === order.id ? "Deleting..." : "Delete"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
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
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <IconPlus />
                Create Order
              </button>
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
                <div className="stat-value">{loading ? "--" : totalOrders}</div>
                <div className="stat-meta">Persisted orders belonging to @{user.username}</div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Units</span>
                  <span className="stat-icon">
                    <IconLayers />
                  </span>
                </div>
                <div className="stat-value">{loading ? "--" : totalUnits}</div>
                <div className="stat-meta">Combined quantity across all orders</div>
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
                <div className="stat-meta">
                  {kafkaStatus.detail}
                  {kafkaStatus.lastSentMessage ? ` · Last: "${kafkaStatus.lastSentMessage}"` : ""}
                </div>
              </div>
            </section>

            {renderOrdersTable({ showSearch: false })}
          </>
        )}

        {activePage === "orders" && renderOrdersTable({ showSearch: true })}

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

            <div className="card settings-card-full">
              <div className="card-header">
                <h2 className="card-title">Verify Kafka Messages (CLI Consumer)</h2>
              </div>
              <div className="settings-body">
                <pre className="code-block">
                  docker exec -it kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --from-beginning
                </pre>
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
                <div className="form-group">
                  <label className="form-label" htmlFor="product-input">
                    Product Name
                  </label>
                  <input
                    id="product-input"
                    type="text"
                    className={`form-input ${formErrors.product ? "invalid" : ""}`}
                    placeholder="e.g. Monitor"
                    value={productInput}
                    onChange={(e) => {
                      setProductInput(e.target.value);
                      if (formErrors.product) {
                        setFormErrors((prev) => ({ ...prev, product: undefined }));
                      }
                    }}
                    autoFocus
                    disabled={submitting}
                  />
                  {formErrors.product && (
                    <span className="form-error">{formErrors.product}</span>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="quantity-input">
                    Quantity
                  </label>
                  <input
                    id="quantity-input"
                    type="number"
                    min="1"
                    step="1"
                    className={`form-input ${formErrors.quantity ? "invalid" : ""}`}
                    value={quantityInput}
                    onChange={(e) => {
                      setQuantityInput(e.target.value);
                      if (formErrors.quantity) {
                        setFormErrors((prev) => ({ ...prev, quantity: undefined }));
                      }
                    }}
                    disabled={submitting}
                  />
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
                <button type="submit" className="btn btn-primary" disabled={submitting}>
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
