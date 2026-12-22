import { useCallback, useEffect, useMemo, useState } from "react";
import {
  IconActivity,
  IconBox,
  IconClock,
  IconLogOut,
  IconMenu,
  IconRadio,
  IconRefresh,
  IconSettings,
} from "../components/Icons.jsx";
import { apiRequest } from "../lib/api.js";

function formatTimestamp(iso) {
  if (!iso) return "--";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export default function ConsumerDashboard({ user, onLogout, onUnauthorized }) {
  const [activePage, setActivePage] = useState("stream");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [events, setEvents] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [streamState, setStreamState] = useState("connecting"); // connecting | live | disconnected
  const [consumerStatus, setConsumerStatus] = useState({
    broker: "localhost:9092",
    topic: "orders",
    groupId: "order-consumer-group",
    totalReceived: 0,
    activeSubscribers: 0,
    lastReceivedAt: null,
  });
  const [errorMessage, setErrorMessage] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const loadSnapshot = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (isRefresh) setRefreshing(true);
      try {
        const [history, status] = await Promise.all([
          apiRequest("/api/consumer/events/history"),
          apiRequest("/api/consumer/status"),
        ]);
        if (Array.isArray(history)) {
          setEvents(history);
        }
        if (status) {
          setConsumerStatus(status);
        }
        setErrorMessage("");
      } catch (err) {
        if (err.status === 401) {
          onUnauthorized();
          return;
        }
        setErrorMessage(`Could not load consumer data: ${err.message}`);
      } finally {
        setRefreshing(false);
      }
    },
    [onUnauthorized]
  );

  // Load initial event history and status
  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  // Connect to protected Server-Sent Events (SSE) stream
  useEffect(() => {
    let closed = false;
    setStreamState("connecting");

    const source = new EventSource("/api/consumer/events", {
      withCredentials: true,
    });

    source.addEventListener("connected", () => {
      if (!closed) {
        setStreamState("live");
        setErrorMessage("");
      }
    });

    source.addEventListener("order-event", (event) => {
      if (closed) return;
      try {
        const payload = JSON.parse(event.data);
        setEvents((prev) => {
          const exists = prev.some((item) => item.eventId === payload.eventId);
          if (exists) return prev;
          return [payload, ...prev].slice(0, 100);
        });
        setConsumerStatus((prev) => ({
          ...prev,
          totalReceived: Math.max((prev.totalReceived || 0) + 1, payload.eventId || 0),
          lastMessage: payload.message,
          lastReceivedAt: payload.receivedAt,
        }));
      } catch {
        // Ignore malformed payloads
      }
    });

    source.onerror = () => {
      if (!closed) {
        setStreamState("disconnected");
      }
    };

    return () => {
      closed = true;
      source.close();
    };
  }, []);

  const filteredEvents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return events;
    return events.filter(
      (evt) =>
        String(evt.message || "").toLowerCase().includes(query) ||
        String(evt.eventId).includes(query) ||
        String(evt.offset).includes(query)
    );
  }, [events, searchQuery]);

  const navigate = (page) => {
    setActivePage(page);
    setSidebarOpen(false);
  };

  const streamStatusMeta = {
    live: { label: "Live Stream", cssClass: "status-connected", dot: "#22c55e" },
    connecting: { label: "Connecting", cssClass: "status-unverified", dot: "#f59e0b" },
    disconnected: { label: "Reconnecting", cssClass: "status-disconnected", dot: "#ef4444" },
  }[streamState];

  const headerMeta = {
    stream: {
      title: "Consumer Dashboard",
      subtitle: "Real-time messages consumed from the Apache Kafka orders topic via SSE.",
    },
    settings: {
      title: "Consumer Settings",
      subtitle: "Review your authenticated account and Kafka consumer group details.",
    },
  }[activePage];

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
          <span className="brand-mark brand-mark-consumer">
            <IconBox />
          </span>
          <div>
            <div className="brand-name">OrderFlow</div>
            <div className="brand-sub">Consumer Portal</div>
          </div>
        </div>

        <div className="nav-section-label">Menu</div>
        <nav className="nav-list" aria-label="Consumer navigation">
          <button
            type="button"
            className={`nav-item ${activePage === "stream" ? "active active-consumer" : ""}`}
            onClick={() => navigate("stream")}
          >
            <IconRadio />
            Live Stream
          </button>
          <button
            type="button"
            className={`nav-item ${activePage === "settings" ? "active active-consumer" : ""}`}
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
            <span>SSE: {streamStatusMeta.label}</span>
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
            <span className="role-badge role-badge-consumer header-role-badge">
              Consumer
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => loadSnapshot({ isRefresh: true })}
              disabled={refreshing}
            >
              {refreshing ? <span className="spinner spinner-sm" /> : <IconRefresh />}
              Refresh
            </button>
          </div>
        </header>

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

        {activePage === "stream" && (
          <>
            <section className="stats-grid" aria-label="Consumer metrics">
              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">SSE Stream Status</span>
                  <span className="stat-icon stat-icon-consumer">
                    <IconRadio />
                  </span>
                </div>
                <div>
                  <span className={`status-pill ${streamStatusMeta.cssClass}`}>
                    <span className="status-dot" />
                    {streamStatusMeta.label}
                  </span>
                </div>
                <div className="stat-meta">
                  Endpoint: /api/consumer/events · Topic: {consumerStatus.topic}
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Messages Received</span>
                  <span className="stat-icon stat-icon-consumer">
                    <IconActivity />
                  </span>
                </div>
                <div className="stat-value">{consumerStatus.totalReceived ?? events.length}</div>
                <div className="stat-meta">
                  Group: {consumerStatus.groupId}
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-header">
                  <span className="stat-label">Last Event Received</span>
                  <span className="stat-icon stat-icon-consumer">
                    <IconClock />
                  </span>
                </div>
                <div className="stat-value-sm">
                  {formatTimestamp(consumerStatus.lastReceivedAt)}
                </div>
                <div className="stat-meta">
                  {events.length} events shown in this live view
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Live Order Events</h2>
                  <p className="card-subtitle">
                    New messages published by Producers appear here automatically.
                  </p>
                </div>
                <div className="card-header-controls">
                  <input
                    type="text"
                    className="search-input"
                    placeholder="Filter messages or offset..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {events.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setEvents([])}
                    >
                      Clear View
                    </button>
                  )}
                </div>
              </div>

              {filteredEvents.length === 0 ? (
                <div className="state-box">
                  <p className="state-title">
                    {searchQuery.trim()
                      ? "No matching order events"
                      : "Waiting for Kafka order events"}
                  </p>
                  <p className="state-desc">
                    {searchQuery.trim()
                      ? "Try clearing your search filter."
                      : "When an authenticated Producer creates an order, it will appear here in real time."}
                  </p>
                </div>
              ) : (
                <div className="table-wrapper">
                  <table className="orders-table">
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Message Payload</th>
                        <th>Topic</th>
                        <th>Partition / Offset</th>
                        <th>Received At</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEvents.map((evt) => (
                        <tr key={`${evt.eventId}-${evt.offset}`}>
                          <td>
                            <span className="order-id-badge order-id-badge-consumer">
                              #{evt.eventId}
                            </span>
                          </td>
                          <td>
                            <span className="event-message-text">{evt.message}</span>
                          </td>
                          <td>
                            <span className="qty-badge">{evt.topic}</span>
                          </td>
                          <td className="mono-cell">
                            p{evt.partition} / @{evt.offset}
                          </td>
                          <td className="mono-cell">
                            {formatTimestamp(evt.receivedAt)}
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
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
