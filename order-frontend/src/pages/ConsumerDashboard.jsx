import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EventsOverTimeChart,
  OrdersByProducerChart,
  ProcessingTimeMetrics,
  StatusBreakdownChart,
} from "../components/AnalyticsCharts.jsx";
import EventDetailDrawer from "../components/EventDetailDrawer.jsx";
import {
  IconActivity,
  IconAlertTriangle,
  IconBarChart,
  IconBell,
  IconBox,
  IconCheckCircle,
  IconChevronRight,
  IconClock,
  IconDashboard,
  IconLogOut,
  IconMenu,
  IconRadio,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconShield,
  IconSort,
  IconX,
  IconZap,
} from "../components/Icons.jsx";
import { apiRequest } from "../lib/api.js";

const EMPTY_ANALYTICS = {
  summary: {
    totalEvents: 0,
    processedEvents: 0,
    pendingEvents: 0,
    failedEvents: 0,
    totalQuantity: 0,
    successRate: 100,
  },
  processingMetrics: {
    avgMs: 0,
    minMs: 0,
    maxMs: 0,
    sampleCount: 0,
  },
  statusBreakdown: { PROCESSED: 0, PENDING: 0, FAILED: 0 },
  orderStatusBreakdown: {
    PENDING: 0,
    PUBLISHED: 0,
    PROCESSING: 0,
    COMPLETED: 0,
    FAILED: 0,
    TOTAL: 0,
  },
  eventsOverTime: [],
  ordersByProducer: [],
  producers: [],
  recentActivity: [],
};

function formatTimestamp(iso) {
  if (!iso) return "--";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatRelativeTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  const diffSec = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString();
}

export default function ConsumerDashboard({ user, onLogout, onUnauthorized }) {
  const [activePage, setActivePage] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [events, setEvents] = useState([]);
  const [analytics, setAnalytics] = useState(EMPTY_ANALYTICS);
  const [consumerStatus, setConsumerStatus] = useState({
    broker: "localhost:9092",
    topic: "orders",
    groupId: "order-consumer-group",
    totalReceived: 0,
    processedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    avgProcessingTimeMs: 0,
    activeSubscribers: 0,
    lastReceivedAt: null,
  });

  // Live Feed search, filter, and sort
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [producerFilter, setProducerFilter] = useState("all");
  const [sortBy, setSortBy] = useState("receivedAt");
  const [sortDir, setSortDir] = useState("desc");

  const [streamState, setStreamState] = useState("connecting"); // connecting | live | disconnected
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Event Details drawer
  const [selectedEvent, setSelectedEvent] = useState(null);

  // Notifications & Toasts
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const notifRef = useRef(null);
  const loadFeedRef = useRef(null);
  const prevStreamStateRef = useRef("connecting");
  const seenEventFinalStatesRef = useRef(new Set());

  const pushNotification = useCallback(({ type, title, message, eventData = null }) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const entry = {
      id,
      type, // info | success | warning | error
      title,
      message,
      timestamp: new Date().toISOString(),
      read: false,
      eventData,
    };

    setNotifications((prev) => [entry, ...prev].slice(0, 30));
    setToasts((prev) => [entry, ...prev].slice(0, 3));

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Close notification dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const loadAnalyticsAndStatus = useCallback(async () => {
    const [analyticsData, statusData] = await Promise.all([
      apiRequest("/api/consumer/analytics"),
      apiRequest("/api/consumer/status"),
    ]);
    if (analyticsData) setAnalytics(analyticsData);
    if (statusData) setConsumerStatus(statusData);
  }, []);

  const loadFeed = useCallback(async () => {
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set("search", searchQuery.trim());
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (producerFilter !== "all") params.set("producer", producerFilter);
    params.set("sortBy", sortBy);
    params.set("sortDir", sortDir);
    params.set("limit", "250");

    const history = await apiRequest(`/api/consumer/events/history?${params.toString()}`);
    if (Array.isArray(history)) {
      setEvents(history);
    }
  }, [searchQuery, statusFilter, producerFilter, sortBy, sortDir]);

  useEffect(() => {
    loadFeedRef.current = loadFeed;
  }, [loadFeed]);

  const loadAll = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (isRefresh) {
        setRefreshing(true);
      }
      try {
        await Promise.all([loadAnalyticsAndStatus(), loadFeed()]);
        setErrorMessage("");
      } catch (err) {
        if (err.status === 401) {
          onUnauthorized();
          return;
        }
        setErrorMessage(`Could not load consumer data: ${err.message}`);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadAnalyticsAndStatus, loadFeed, onUnauthorized]
  );

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Real-time SSE stream connection
  useEffect(() => {
    let closed = false;
    setStreamState("connecting");

    const source = new EventSource("/api/consumer/events", {
      withCredentials: true,
    });

    source.addEventListener("connected", () => {
      if (closed) return;
      const wasDisconnected = prevStreamStateRef.current === "disconnected";
      prevStreamStateRef.current = "live";
      setStreamState("live");
      setErrorMessage("");
      if (wasDisconnected) {
        pushNotification({
          type: "success",
          title: "Stream Reconnected",
          message: "Live SSE connection to Kafka order events has been restored.",
        });
        loadAnalyticsAndStatus().catch(() => {});
      }
    });

    source.addEventListener("order-event", (event) => {
      if (closed) return;
      try {
        const payload = JSON.parse(event.data);
        setEvents((prev) => {
          const idx = prev.findIndex((item) => item.eventId === payload.eventId);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = payload;
            return next;
          }
          return [payload, ...prev].slice(0, 250);
        });

        setSelectedEvent((prev) =>
          prev && prev.eventId === payload.eventId ? payload : prev
        );

        // Refresh backend-computed analytics/KPIs and active filtered feed so totals, charts & filters stay exact
        loadAnalyticsAndStatus().catch(() => {});
        if (loadFeedRef.current) {
          loadFeedRef.current().catch(() => {});
        }

        // Emit one notification per final status transition to avoid duplicate spam
        const stateKey = `${payload.eventId}:${payload.status}`;
        if (!seenEventFinalStatesRef.current.has(stateKey)) {
          if (payload.status === "FAILED") {
            seenEventFinalStatesRef.current.add(stateKey);
            pushNotification({
              type: "error",
              title: `Processing Failed · Event #${payload.eventId}`,
              message: payload.errorMessage || "An incoming Kafka order event failed processing.",
              eventData: payload,
            });
          } else if (payload.status === "PROCESSED") {
            seenEventFinalStatesRef.current.add(stateKey);
            pushNotification({
              type: "info",
              title: `New Order Event #${payload.eventId}`,
              message: `${payload.product || "Order"} (Qty ${payload.quantity ?? "--"}) from ${
                payload.producerName || payload.producerUsername || "Producer"
              }`,
              eventData: payload,
            });
          }
        }
      } catch {
        // Ignore malformed SSE frames
      }
    });

    source.onerror = () => {
      if (closed) return;
      if (prevStreamStateRef.current !== "disconnected") {
        prevStreamStateRef.current = "disconnected";
        setStreamState("disconnected");
        pushNotification({
          type: "warning",
          title: "Connection Interrupted",
          message: "SSE stream disconnected. Attempting to reconnect automatically...",
        });
      }
    };

    return () => {
      closed = true;
      source.close();
    };
  }, [loadAnalyticsAndStatus, pushNotification]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir(column === "receivedAt" || column === "eventId" ? "desc" : "asc");
    }
  };

  const resetFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setProducerFilter("all");
    setSortBy("receivedAt");
    setSortDir("desc");
  };

  const navigate = (page) => {
    setActivePage(page);
    setSidebarOpen(false);
  };

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const clearNotifications = () => {
    setNotifications([]);
  };

  const streamStatusMeta = {
    live: { label: "Live", cssClass: "status-connected", dot: "#22c55e" },
    connecting: { label: "Connecting", cssClass: "status-unverified", dot: "#f59e0b" },
    disconnected: { label: "Reconnecting", cssClass: "status-disconnected", dot: "#ef4444" },
  }[streamState];

  const headerMeta = {
    dashboard: {
      title: "Consumer Dashboard",
      subtitle: "Real-time overview of incoming Kafka order events and processing health.",
    },
    feed: {
      title: "Live Order Feed",
      subtitle: "Search, filter, sort, and inspect incoming Kafka events in real time.",
    },
    analytics: {
      title: "Event Analytics",
      subtitle: "Throughput trends, producer breakdown, and processing latency metrics.",
    },
    settings: {
      title: "Consumer Settings",
      subtitle: "Authenticated account, Kafka consumer group, and access details.",
    },
  }[activePage];

  const {
    summary,
    processingMetrics,
    statusBreakdown,
    orderStatusBreakdown = { PENDING: 0, PUBLISHED: 0, PROCESSING: 0, COMPLETED: 0, FAILED: 0, TOTAL: 0 },
    eventsOverTime,
    ordersByProducer,
    producers,
    recentActivity,
  } = analytics;
  const hasActiveFilters =
    searchQuery.trim() !== "" || statusFilter !== "ALL" || producerFilter !== "all";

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
            <div className="brand-sub">Consumer Portal</div>
          </div>
        </div>

        <div className="nav-section-label">Monitoring</div>
        <nav className="nav-list" aria-label="Consumer navigation">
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
            className={`nav-item ${activePage === "feed" ? "active" : ""}`}
            onClick={() => navigate("feed")}
          >
            <IconRadio />
            Live Order Feed
            {summary.totalEvents > 0 && (
              <span className="nav-count-pill">{summary.totalEvents}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-item ${activePage === "analytics" ? "active" : ""}`}
            onClick={() => navigate("analytics")}
          >
            <IconBarChart />
            Analytics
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
            <div className="sidebar-user-meta">@{user.username} · Consumer</div>
          </div>
          <div className="sidebar-footer-row">
            <span
              className="status-dot"
              style={{ backgroundColor: streamStatusMeta.dot }}
            />
            <span>SSE Stream: {streamStatusMeta.label}</span>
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
              <h1 className="page-title">{headerMeta.title}</h1>
              <p className="page-subtitle">{headerMeta.subtitle}</p>
            </div>
          </div>

          <div className="header-actions">
            <span className={`status-pill ${streamStatusMeta.cssClass}`}>
              <span className="status-dot" />
              {streamStatusMeta.label}
            </span>

            {/* Notification Bell & Dropdown */}
            <div className="notif-wrap" ref={notifRef}>
              <button
                type="button"
                className="btn btn-secondary notif-btn"
                onClick={() => setNotifOpen((open) => !open)}
                aria-label={`Notifications (${unreadCount} unread)`}
              >
                <IconBell />
                {unreadCount > 0 && (
                  <span className="notif-badge">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="notif-panel" role="dialog" aria-label="Notifications">
                  <div className="notif-panel-header">
                    <strong>Notifications</strong>
                    <div className="notif-panel-actions">
                      {unreadCount > 0 && (
                        <button type="button" className="notif-link-btn" onClick={markAllRead}>
                          Mark all read
                        </button>
                      )}
                      {notifications.length > 0 && (
                        <button type="button" className="notif-link-btn" onClick={clearNotifications}>
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="notif-empty">
                      No notifications yet. New events, failures, and connection
                      updates will appear here.
                    </div>
                  ) : (
                    <div className="notif-list">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className={`notif-item ${n.read ? "read" : "unread"} notif-${n.type}`}
                          onClick={() => {
                            setNotifications((prev) =>
                              prev.map((item) =>
                                item.id === n.id ? { ...item, read: true } : item
                              )
                            );
                            if (n.eventData) {
                              setSelectedEvent(n.eventData);
                              setNotifOpen(false);
                            }
                          }}
                        >
                          <span className={`notif-dot dot-${n.type}`} />
                          <div className="notif-item-body">
                            <div className="notif-item-title">{n.title}</div>
                            <div className="notif-item-msg">{n.message}</div>
                            <div className="notif-item-time">
                              {formatRelativeTime(n.timestamp)}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => loadAll({ isRefresh: true })}
              disabled={refreshing}
            >
              {refreshing ? <span className="spinner spinner-sm" /> : <IconRefresh />}
              Refresh
            </button>
          </div>
        </header>

        {errorMessage && (
          <div className="alert alert-error" role="alert">
            <div className="alert-content">
              <IconAlertTriangle />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              className="alert-close"
              onClick={() => setErrorMessage("")}
              aria-label="Dismiss error message"
            >
              <IconX />
            </button>
          </div>
        )}

        {/* ================= DASHBOARD OVERVIEW ================= */}
        {activePage === "dashboard" && (
          <>
            <section className="kpi-grid-4" aria-label="Consumer event metrics">
              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Events Received</span>
                  <span className="stat-icon">
                    <IconActivity />
                  </span>
                </div>
                <div className="stat-value">{summary.totalEvents}</div>
                <div className="stat-meta">
                  Topic: {consumerStatus.topic} · {summary.totalQuantity} units
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Successfully Processed</span>
                  <span className="stat-icon stat-icon-success">
                    <IconCheckCircle />
                  </span>
                </div>
                <div className="stat-value">{summary.processedEvents}</div>
                <div className="stat-meta">
                  Success rate: {summary.successRate}%
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Pending Events</span>
                  <span className="stat-icon stat-icon-warning">
                    <IconClock />
                  </span>
                </div>
                <div className="stat-value">{summary.pendingEvents}</div>
                <div className="stat-meta">
                  Awaiting processing completion
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Failed Events</span>
                  <span className="stat-icon stat-icon-danger">
                    <IconAlertTriangle />
                  </span>
                </div>
                <div className="stat-value">{summary.failedEvents}</div>
                <div className="stat-meta">
                  Avg latency: {processingMetrics.sampleCount > 0 ? `${processingMetrics.avgMs} ms` : "--"}
                </div>
              </div>
            </section>

            <section className="card section-gap" aria-label="Order lifecycle status">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Order Processing Pipeline</h2>
                  <p className="card-subtitle">
                    Live database status across incoming, pending, processing, completed, and failed orders.
                  </p>
                </div>
              </div>
              <div className="pipeline-strip">
                <div className="pipeline-item">
                  <span className="pipeline-label">Incoming Total</span>
                  <strong className="pipeline-val">{orderStatusBreakdown.TOTAL ?? 0}</strong>
                </div>
                <div className="pipeline-item">
                  <span className="pipeline-label">Pending (Outbox)</span>
                  <strong className="pipeline-val">{orderStatusBreakdown.PENDING ?? 0}</strong>
                </div>
                <div className="pipeline-item">
                  <span className="pipeline-label">Published (Kafka)</span>
                  <strong className="pipeline-val">{orderStatusBreakdown.PUBLISHED ?? 0}</strong>
                </div>
                <div className="pipeline-item">
                  <span className="pipeline-label">Processing</span>
                  <strong className="pipeline-val">{orderStatusBreakdown.PROCESSING ?? 0}</strong>
                </div>
                <div className="pipeline-item">
                  <span className="pipeline-label">Completed</span>
                  <strong className="pipeline-val text-blue">{orderStatusBreakdown.COMPLETED ?? 0}</strong>
                </div>
                <div className="pipeline-item">
                  <span className="pipeline-label">Failed (DLT)</span>
                  <strong className="pipeline-val text-red">{orderStatusBreakdown.FAILED ?? 0}</strong>
                </div>
              </div>
            </section>

            <section className="analytics-split">
              <div className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Events Over Time</h2>
                    <p className="card-subtitle">
                      Volume of Kafka messages received on topic <code>{consumerStatus.topic}</code>
                    </p>
                  </div>
                </div>
                <div className="card-body-pad">
                  <EventsOverTimeChart data={eventsOverTime} height={220} />
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Processing Status</h2>
                    <p className="card-subtitle">Distribution across all persisted events</p>
                  </div>
                </div>
                <div className="card-body-pad">
                  <StatusBreakdownChart
                    breakdown={statusBreakdown}
                    total={summary.totalEvents}
                  />
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Recent Event Activity</h2>
                  <p className="card-subtitle">
                    Click any event to inspect Kafka metadata and formatted JSON payload.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate("feed")}
                >
                  Open Live Feed
                  <IconChevronRight />
                </button>
              </div>

              {loading ? (
                <div className="state-box">
                  <div className="spinner" />
                  <p className="state-title">Loading recent events...</p>
                </div>
              ) : recentActivity.length === 0 ? (
                <div className="state-box">
                  <p className="state-title">No order events received yet</p>
                  <p className="state-desc">
                    When an authenticated Producer creates an order, it will stream here automatically.
                  </p>
                </div>
              ) : (
                <div className="table-wrapper">
                  <table className="orders-table clickable-table">
                    <thead>
                      <tr>
                        <th>Event ID</th>
                        <th>Order</th>
                        <th>Producer</th>
                        <th>Product</th>
                        <th>Qty</th>
                        <th>Received</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentActivity.map((evt) => (
                        <tr key={evt.eventId} onClick={() => setSelectedEvent(evt)}>
                          <td>
                            <span className="order-id-badge">#{evt.eventId}</span>
                          </td>
                          <td className="mono-cell">
                            {evt.orderId != null ? `#${evt.orderId}` : "--"}
                          </td>
                          <td>
                            <div className="producer-cell">
                              <span className="producer-cell-name">
                                {evt.producerName || "Unknown"}
                              </span>
                              <span className="producer-cell-user">
                                @{evt.producerUsername || "system"}
                              </span>
                            </div>
                          </td>
                          <td className="product-name">{evt.product || "Malformed payload"}</td>
                          <td>
                            <span className="qty-badge">{evt.quantity ?? "--"}</span>
                          </td>
                          <td className="mono-cell">{formatTimestamp(evt.receivedAt)}</td>
                          <td>
                            <span
                              className={`event-status-badge status-${(evt.status || "PENDING").toLowerCase()}`}
                            >
                              {evt.status}
                            </span>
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

        {/* ================= LIVE ORDER FEED ================= */}
        {activePage === "feed" && (
          <section className="card">
            <div className="card-header feed-header">
              <div>
                <h2 className="card-title">Live Kafka Order Feed</h2>
                <p className="card-subtitle">
                  Showing {events.length} event{events.length === 1 ? "" : "s"} · Updates automatically via SSE
                </p>
              </div>
              <div className="feed-toolbar">
                <div className="search-input-wrap">
                  <IconSearch />
                  <input
                    type="text"
                    className="search-input feed-search-input"
                    placeholder="Search ID, product, producer..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                <select
                  className="filter-select"
                  value={statusFilter}
                  aria-label="Filter by status"
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="ALL">All statuses</option>
                  <option value="PROCESSED">Processed</option>
                  <option value="PENDING">Pending</option>
                  <option value="FAILED">Failed</option>
                </select>

                <select
                  className="filter-select"
                  value={producerFilter}
                  aria-label="Filter by producer"
                  onChange={(e) => setProducerFilter(e.target.value)}
                >
                  <option value="all">All producers</option>
                  {producers.map((p) => (
                    <option key={p.username} value={p.username}>
                      {p.name} (@{p.username})
                    </option>
                  ))}
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={resetFilters}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="state-box">
                <div className="spinner" />
                <p className="state-title">Loading event feed...</p>
              </div>
            ) : events.length === 0 ? (
              <div className="state-box">
                <p className="state-title">
                  {hasActiveFilters
                    ? "No events match your filters"
                    : "Waiting for Kafka order events"}
                </p>
                <p className="state-desc">
                  {hasActiveFilters
                    ? "Try adjusting or clearing your search and filter criteria."
                    : "New orders published by Producers appear here automatically without refreshing."}
                </p>
                {hasActiveFilters && (
                  <button type="button" className="btn btn-secondary" onClick={resetFilters}>
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="table-wrapper">
                <table className="orders-table clickable-table">
                  <thead>
                    <tr>
                      <th>
                        <button type="button" className="sort-th-btn" onClick={() => handleSort("eventId")}>
                          Event ID <IconSort />
                        </button>
                      </th>
                      <th>
                        <button type="button" className="sort-th-btn" onClick={() => handleSort("orderId")}>
                          Order ID <IconSort />
                        </button>
                      </th>
                      <th>
                        <button type="button" className="sort-th-btn" onClick={() => handleSort("producer")}>
                          Producer <IconSort />
                        </button>
                      </th>
                      <th>
                        <button type="button" className="sort-th-btn" onClick={() => handleSort("product")}>
                          Product <IconSort />
                        </button>
                      </th>
                      <th>
                        <button type="button" className="sort-th-btn" onClick={() => handleSort("quantity")}>
                          Qty <IconSort />
                        </button>
                      </th>
                      <th>
                        <button type="button" className="sort-th-btn" onClick={() => handleSort("receivedAt")}>
                          Received At <IconSort />
                        </button>
                      </th>
                      <th>
                        <button type="button" className="sort-th-btn" onClick={() => handleSort("status")}>
                          Status <IconSort />
                        </button>
                      </th>
                      <th aria-label="Details" />
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((evt) => (
                      <tr key={evt.eventId} onClick={() => setSelectedEvent(evt)}>
                        <td>
                          <span className="order-id-badge">#{evt.eventId}</span>
                        </td>
                        <td className="mono-cell">
                          {evt.orderId != null ? `#${evt.orderId}` : "--"}
                        </td>
                        <td>
                          <div className="producer-cell">
                            <span className="producer-cell-name">
                              {evt.producerName || "Unknown"}
                            </span>
                            <span className="producer-cell-user">
                              @{evt.producerUsername || "system"}
                            </span>
                          </div>
                        </td>
                        <td className="product-name">
                          {evt.product || (
                            <span className="muted-italic">Malformed payload</span>
                          )}
                        </td>
                        <td>
                          <span className="qty-badge">{evt.quantity ?? "--"}</span>
                        </td>
                        <td className="mono-cell">{formatTimestamp(evt.receivedAt)}</td>
                        <td>
                          <span
                            className={`event-status-badge status-${(evt.status || "PENDING").toLowerCase()}`}
                          >
                            {evt.status}
                          </span>
                        </td>
                        <td className="td-chevron">
                          <IconChevronRight />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ================= ANALYTICS ================= */}
        {activePage === "analytics" && (
          <>
            <section className="kpi-grid-4">
              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Total Units Ordered</span>
                  <span className="stat-icon">
                    <IconBox />
                  </span>
                </div>
                <div className="stat-value">{summary.totalQuantity}</div>
                <div className="stat-meta">Across {summary.totalEvents} order events</div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Success Rate</span>
                  <span className="stat-icon stat-icon-success">
                    <IconCheckCircle />
                  </span>
                </div>
                <div className="stat-value">{summary.successRate}%</div>
                <div className="stat-meta">
                  {summary.processedEvents} processed · {summary.failedEvents} failed
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Avg Processing Time</span>
                  <span className="stat-icon">
                    <IconZap />
                  </span>
                </div>
                <div className="stat-value">
                  {processingMetrics.sampleCount > 0 ? `${processingMetrics.avgMs} ms` : "--"}
                </div>
                <div className="stat-meta">
                  Based on {processingMetrics.sampleCount} persisted samples
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Active Producers</span>
                  <span className="stat-icon">
                    <IconBarChart />
                  </span>
                </div>
                <div className="stat-value">{ordersByProducer.length}</div>
                <div className="stat-meta">Distinct publishers in Kafka history</div>
              </div>
            </section>

            <section className="card section-gap">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Events Received Over Time</h2>
                  <p className="card-subtitle">
                    Aggregated directly from persisted Kafka event timestamps (UTC buckets)
                  </p>
                </div>
              </div>
              <div className="card-body-pad">
                <EventsOverTimeChart data={eventsOverTime} height={260} />
              </div>
            </section>

            <section className="analytics-2col section-gap">
              <div className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Orders by Producer</h2>
                    <p className="card-subtitle">Event volume and total units per producer</p>
                  </div>
                </div>
                <div className="card-body-pad">
                  <OrdersByProducerChart producers={ordersByProducer} />
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Successful & Failed Events</h2>
                    <p className="card-subtitle">Overall processing outcome breakdown</p>
                  </div>
                </div>
                <div className="card-body-pad">
                  <StatusBreakdownChart
                    breakdown={statusBreakdown}
                    total={summary.totalEvents}
                  />
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Processing Time Metrics</h2>
                  <p className="card-subtitle">
                    Measured end-to-end consumer parse & persistence latency
                  </p>
                </div>
              </div>
              <div className="card-body-pad">
                <ProcessingTimeMetrics metrics={processingMetrics} />
              </div>
            </section>
          </>
        )}

        {/* ================= SETTINGS ================= */}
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
                <h2 className="card-title">Kafka Consumer Configuration</h2>
              </div>
              <div className="settings-body">
                <div className="kv-row">
                  <span className="kv-key">Bootstrap Server</span>
                  <span className="kv-value">{consumerStatus.broker}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Subscribed Topic</span>
                  <span className="kv-value">{consumerStatus.topic}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Consumer Group</span>
                  <span className="kv-value">{consumerStatus.groupId}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Active SSE Subscribers</span>
                  <span className="kv-value">{consumerStatus.activeSubscribers ?? 0}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">Persisted Events</span>
                  <span className="kv-value">{summary.totalEvents}</span>
                </div>
              </div>
            </div>

            <div className="card settings-card-full">
              <div className="card-header">
                <h2 className="card-title">Access Control & Security</h2>
              </div>
              <div className="settings-body">
                <div className="security-summary-row">
                  <span className="stat-icon">
                    <IconShield />
                  </span>
                  <div>
                    <strong>Role-Based Event Protection</strong>
                    <p className="security-summary-desc">
                      All Consumer REST endpoints, analytics queries, event detail records,
                      and the live SSE stream are protected by Spring Security and require{" "}
                      <code>ROLE_CONSUMER</code>. Producer credentials and private user emails
                      are never included in event payloads.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Event Detail Slide-over Drawer */}
      {selectedEvent && (
        <EventDetailDrawer
          eventSummary={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onUnauthorized={onUnauthorized}
        />
      )}

      {/* Real-time Toast Alerts */}
      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-card toast-${t.type}`}>
              <span className={`notif-dot dot-${t.type}`} />
              <div className="toast-body">
                <div className="toast-title">{t.title}</div>
                <div className="toast-msg">{t.message}</div>
              </div>
              <button
                type="button"
                className="toast-close"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
              >
                <IconX />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
