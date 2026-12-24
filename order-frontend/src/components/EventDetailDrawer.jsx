import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { IconAlertTriangle, IconCheck, IconCopy, IconX } from "./Icons.jsx";

function formatFullTimestamp(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function prettyJson(raw) {
  if (!raw) return "{}";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export default function EventDetailDrawer({
  eventSummary,
  onClose,
  onUnauthorized,
}) {
  const [detail, setDetail] = useState(eventSummary);
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);

  useEffect(() => {
    setDetail(eventSummary);
    if (!eventSummary?.eventId) return;

    let active = true;
    setLoading(true);
    apiRequest(`/api/consumer/events/${eventSummary.eventId}`)
      .then((fresh) => {
        if (active && fresh) setDetail(fresh);
      })
      .catch((err) => {
        if (err.status === 401 && onUnauthorized) {
          onUnauthorized();
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [eventSummary, onUnauthorized]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (!detail) return null;

  const formattedPayload = prettyJson(detail.payloadJson);
  const status = (detail.status || "PENDING").toUpperCase();

  const handleCopy = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard API fallback ignored
    }
  };

  return (
    <div className="drawer-overlay" onClick={onClose} role="presentation">
      <aside
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Event #${detail.eventId} details`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <div className="drawer-eyebrow">
              <span>Event Details</span>
              <span className={`event-status-badge status-${status.toLowerCase()}`}>
                {status}
              </span>
            </div>
            <h2 className="drawer-title">
              Event #{detail.eventId}
              {detail.orderId != null ? ` · Order #${detail.orderId}` : ""}
            </h2>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close event details"
          >
            <IconX />
          </button>
        </div>

        <div className="drawer-body">
          {detail.errorMessage && (
            <div className="alert alert-error drawer-error-box">
              <div className="alert-content">
                <IconAlertTriangle />
                <span>{detail.errorMessage}</span>
              </div>
            </div>
          )}

          <section className="drawer-section">
            <h3 className="drawer-section-title">Order Information</h3>
            <div className="drawer-kv-grid">
              <div className="drawer-kv">
                <span className="drawer-k">Order ID</span>
                <span className="drawer-v mono">
                  {detail.orderId != null ? `#${detail.orderId}` : "N/A"}
                </span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Product</span>
                <span className="drawer-v">{detail.product || "Unknown"}</span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Quantity</span>
                <span className="drawer-v">
                  {detail.quantity != null ? detail.quantity : "--"}
                </span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Producer</span>
                <span className="drawer-v">
                  {detail.producerName || "Unknown"}
                  {detail.producerUsername ? ` (@${detail.producerUsername})` : ""}
                </span>
              </div>
            </div>
          </section>

          <section className="drawer-section">
            <h3 className="drawer-section-title">Kafka Metadata & Processing</h3>
            <div className="drawer-kv-grid">
              <div className="drawer-kv">
                <span className="drawer-k">Event ID</span>
                <span className="drawer-v drawer-v-copy">
                  <span className="mono">#{detail.eventId}</span>
                  <button
                    type="button"
                    className="inline-copy-btn"
                    onClick={() => handleCopy("id", String(detail.eventId))}
                    title="Copy Event ID"
                  >
                    {copiedKey === "id" ? <IconCheck /> : <IconCopy />}
                  </button>
                </span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Kafka Topic</span>
                <span className="drawer-v mono">{detail.topic}</span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Partition</span>
                <span className="drawer-v mono">{detail.partition}</span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Offset</span>
                <span className="drawer-v mono">{detail.offset}</span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Received At</span>
                <span className="drawer-v">{formatFullTimestamp(detail.receivedAt)}</span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Processed At</span>
                <span className="drawer-v">{formatFullTimestamp(detail.processedAt)}</span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Processing Time</span>
                <span className="drawer-v mono">
                  {detail.processingTimeMs != null ? `${detail.processingTimeMs} ms` : "--"}
                </span>
              </div>
              <div className="drawer-kv">
                <span className="drawer-k">Processing Status</span>
                <span className="drawer-v">
                  <span className={`event-status-badge status-${status.toLowerCase()}`}>
                    {status}
                  </span>
                </span>
              </div>
            </div>
          </section>

          <section className="drawer-section">
            <div className="drawer-json-header">
              <h3 className="drawer-section-title">JSON Payload</h3>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => handleCopy("json", formattedPayload)}
              >
                {copiedKey === "json" ? <IconCheck /> : <IconCopy />}
                <span>{copiedKey === "json" ? "Copied" : "Copy JSON"}</span>
              </button>
            </div>
            <pre className="json-viewer">
              <code>{formattedPayload}</code>
            </pre>
            {loading && <span className="drawer-loading-note">Syncing latest record...</span>}
          </section>
        </div>
      </aside>
    </div>
  );
}
