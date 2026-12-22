import { useCallback, useEffect, useMemo, useState } from "react";

const API_BASE_URL = "http://localhost:8080";

// Minimal inline SVG icons to avoid unnecessary icon library dependencies
function IconBox() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </svg>
  );
}

function IconDashboard() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="7" height="9" x="3" y="3" rx="1" />
      <rect width="7" height="5" x="14" y="3" rx="1" />
      <rect width="7" height="9" x="14" y="12" rx="1" />
      <rect width="7" height="5" x="3" y="16" rx="1" />
    </svg>
  );
}

function IconOrders() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <rect width="6" height="4" x="9" y="3" rx="1" />
      <path d="M9 12h6" />
      <path d="M9 16h4" />
    </svg>
  );
}

function IconSettings() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function IconRefresh() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

function IconPlus() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  );
}

function IconActivity() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

function IconLayers() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
    </svg>
  );
}

function IconMenu() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" x2="20" y1="6" y2="6" />
      <line x1="4" x2="20" y1="12" y2="12" />
      <line x1="4" x2="20" y1="18" y2="18" />
    </svg>
  );
}

function IconX() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Kafka status is strictly derived from live backend verification
  const [kafkaStatus, setKafkaStatus] = useState({
    state: "unverified",
    label: "Unverified",
    detail: "Checking broker connection...",
    broker: "localhost:9092",
    topic: "orders",
    lastSentMessage: null,
  });

  // Feedback alerts
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Create order modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [productInput, setProductInput] = useState("");
  const [quantityInput, setQuantityInput] = useState("1");
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // Auto-dismiss success banner after 4.5 seconds
  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(""), 4500);
    return () => clearTimeout(timer);
  }, [successMessage]);

  const fetchKafkaStatus = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/orders/kafka-status`);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();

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
    } catch {
      setKafkaStatus({
        state: "unverified",
        label: "Unverified",
        detail: "Could not verify Kafka producer status from backend",
        broker: "localhost:9092",
        topic: "orders",
        lastSentMessage: null,
      });
    }
  }, []);

  const fetchOrders = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage("");

      try {
        const response = await fetch(`${API_BASE_URL}/orders`);
        if (!response.ok) {
          throw new Error(`Failed to fetch orders (HTTP ${response.status}).`);
        }
        const data = await response.json();
        setOrders(Array.isArray(data) ? data : []);
      } catch (err) {
        setErrorMessage(
          `Unable to reach the backend at ${API_BASE_URL}/orders. Make sure Spring Boot is running. (${err.message})`
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  // Initial load
  useEffect(() => {
    fetchOrders();
    fetchKafkaStatus();
  }, [fetchOrders, fetchKafkaStatus]);

  // Close modal with Escape key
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

  const openCreateModal = () => {
    setProductInput("");
    setQuantityInput("1");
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

    try {
      const response = await fetch(`${API_BASE_URL}/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          product: productInput.trim(),
          quantity: Number(quantityInput),
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || `Failed to create order (HTTP ${response.status}).`);
      }

      // Add newly created order to dashboard state and close modal
      setOrders((prev) => [...prev, payload]);
      setModalOpen(false);
      setSuccessMessage(
        `Order #${payload.id} (${payload.product} × ${payload.quantity}) created and event sent to Kafka.`
      );

      // Refresh Kafka status after a short moment so last sent message updates
      setTimeout(() => {
        fetchKafkaStatus();
      }, 600);
    } catch (err) {
      setErrorMessage(`Could not create order: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOrder = async (id) => {
    setDeletingId(id);
    setErrorMessage("");

    try {
      const response = await fetch(`${API_BASE_URL}/orders/${id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || `Failed to delete order (HTTP ${response.status}).`);
      }

      // Refresh list from backend to stay in sync
      await fetchOrders({ isRefresh: true });
      setSuccessMessage(`Order #${id} deleted successfully.`);
    } catch (err) {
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
      title: "Dashboard",
      subtitle: "Manage and monitor your orders.",
    },
    orders: {
      title: "Orders",
      subtitle: "View, search, create, and remove customer orders.",
    },
    settings: {
      title: "Settings",
      subtitle: "Review backend API and Apache Kafka configuration.",
    },
  }[activePage];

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
            <p className="state-desc">Fetching latest records from {API_BASE_URL}/orders</p>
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
                  <th className="th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  };

  const kafkaStatusClass =
    kafkaStatus.state === "connected"
      ? "status-connected"
      : kafkaStatus.state === "disconnected"
      ? "status-disconnected"
      : "status-unverified";

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="brand">
          <span className="brand-mark">
            <IconBox />
          </span>
          <div>
            <div className="brand-name">OrderFlow</div>
            <div className="brand-sub">Spring Boot · Kafka</div>
          </div>
        </div>

        <div className="nav-section-label">Menu</div>
        <nav className="nav-list" aria-label="Main navigation">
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
        </div>
      </aside>

      {/* Main Content */}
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

        {/* Feedback Banners */}
        {successMessage && (
          <div className="alert alert-success" role="status">
            <div className="alert-content">{successMessage}</div>
            <button
              type="button"
              className="alert-close"
              onClick={() => setSuccessMessage("")}
              aria-label="Dismiss success message"
            >
              ×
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
              ×
            </button>
          </div>
        )}

        {activePage === "dashboard" && (
          <>
            {/* Dashboard Statistics */}
            <section className="stats-grid" aria-label="Dashboard statistics">
              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Orders</span>
                  <span className="stat-icon">
                    <IconOrders />
                  </span>
                </div>
                <div className="stat-value">{loading ? "—" : totalOrders}</div>
                <div className="stat-meta">Active records stored in Spring Boot</div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Units</span>
                  <span className="stat-icon">
                    <IconLayers />
                  </span>
                </div>
                <div className="stat-value">{loading ? "—" : totalUnits}</div>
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
                <h2 className="card-title">Backend REST API</h2>
              </div>
              <div className="settings-body">
                <div className="kv-row">
                  <span className="kv-key">Base URL</span>
                  <span className="kv-value">{API_BASE_URL}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">List Orders</span>
                  <span className="kv-value">GET /orders</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Create Order</span>
                  <span className="kv-value">POST /orders</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Delete Order</span>
                  <span className="kv-value">DELETE /orders/&#123;id&#125;</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">CORS Origin</span>
                  <span className="kv-value">http://localhost:5173</span>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Apache Kafka Broker</h2>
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

      {/* Create Order Modal */}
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
                  {submitting ? "Creating..." : "Submit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
