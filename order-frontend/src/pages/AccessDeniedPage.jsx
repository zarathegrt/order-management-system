import { IconShield } from "../components/Icons.jsx";

export default function AccessDeniedPage({
  requiredRole,
  userRole,
  onNavigate,
  onLogout,
}) {
  const homePath =
    userRole === "ADMIN"
      ? "/admin/inventory"
      : userRole === "CONSUMER"
      ? "/consumer/dashboard"
      : "/producer/dashboard";
  const homeLabel =
    userRole === "ADMIN"
      ? "Admin Inventory"
      : userRole === "CONSUMER"
      ? "Consumer Dashboard"
      : "Producer Dashboard";

  return (
    <div className="auth-shell">
      <div className="auth-bg-grid" aria-hidden="true" />
      <main className="auth-main">
        <div className="denied-card">
          <div className="denied-icon">
            <IconShield />
          </div>
          <h1 className="denied-title">Access Denied</h1>
          <p className="denied-desc">
            This page requires <strong>{requiredRole}</strong> permissions. Your
            account is registered as a <strong>{userRole}</strong> and cannot
            access {requiredRole === "PRODUCER" ? "Producer" : "Consumer"}-only
            features.
          </p>
          <div className="denied-actions">
            <button
              type="button"
              className="btn btn-primary auth-submit-btn"
              onClick={() => onNavigate(homePath)}
            >
              Return to {homeLabel}
            </button>
            <button
              type="button"
              className="btn btn-secondary auth-google-btn"
              onClick={onLogout}
            >
              Sign out
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
