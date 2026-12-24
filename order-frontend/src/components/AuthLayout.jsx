import { IconBox } from "./Icons.jsx";

export default function AuthLayout({
  subtitle,
  title,
  onNavigate,
  wide = false,
  children,
}) {
  return (
    <div className="auth-shell">
      <div className="auth-bg-grid" aria-hidden="true" />
      <main className="auth-main">
        <div className={`auth-card ${wide ? "auth-card-wide" : ""}`}>
          <div className="auth-card-header">
            <button
              type="button"
              className="auth-brand"
              onClick={() => onNavigate && onNavigate("/")}
              aria-label="OrderFlow home"
            >
              <span className="auth-brand-mark">
                <IconBox />
              </span>
              <span className="auth-brand-name">OrderFlow</span>
            </button>
            {title && <h1 className="auth-title">{title}</h1>}
            {subtitle && <p className="auth-subtitle">{subtitle}</p>}
          </div>

          {children}
        </div>

        <footer className="auth-page-footer">
          <span>Secured by Spring Security</span>
          <span className="auth-footer-dot" aria-hidden="true" />
          <span>OAuth 2.0</span>
          <span className="auth-footer-dot" aria-hidden="true" />
          <span>Apache Kafka</span>
        </footer>
      </main>
    </div>
  );
}
