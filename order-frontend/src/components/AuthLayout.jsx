import { IconBox, IconRadio, IconSend, IconShield } from "./Icons.jsx";

export default function AuthLayout({
  portalRole,
  title,
  subtitle,
  children,
  onNavigate,
}) {
  const isConsumer = portalRole === "CONSUMER";
  const isProducer = portalRole === "PRODUCER";

  return (
    <div className="auth-shell">
      <aside className={`auth-aside ${isConsumer ? "auth-aside-consumer" : ""}`}>
        <button
          type="button"
          className="auth-brand"
          onClick={() => onNavigate("/")}
        >
          <span className="brand-mark">
            <IconBox />
          </span>
          <div className="auth-brand-text">
            <div className="brand-name">OrderFlow</div>
            <div className="brand-sub">Spring Boot · Apache Kafka</div>
          </div>
        </button>

        <div className="auth-aside-body">
          <div className={`portal-chip ${isConsumer ? "portal-chip-consumer" : "portal-chip-producer"}`}>
            {isConsumer ? <IconRadio /> : isProducer ? <IconSend /> : <IconShield />}
            <span>
              {isConsumer
                ? "Consumer Portal"
                : isProducer
                ? "Producer Portal"
                : "Role-Based Access"}
            </span>
          </div>

          <h2 className="auth-aside-title">
            {isConsumer
              ? "Monitor Kafka order events in real time."
              : isProducer
              ? "Create orders and publish live events to Kafka."
              : "Secure authentication for Producers and Consumers."}
          </h2>

          <p className="auth-aside-desc">
            {isConsumer
              ? "Authenticated consumers connect to a protected Server-Sent Events (SSE) stream fed directly from the Kafka orders topic."
              : isProducer
              ? "Authenticated producers manage orders and dispatch event messages reliably to the Apache Kafka orders topic."
              : "Each account is stored securely in PostgreSQL with BCrypt password hashing, Spring Security sessions, and optional Google OAuth 2.0."}
          </p>

          <ul className="auth-feature-list">
            <li>Separate role-protected Producer and Consumer access</li>
            <li>BCrypt password hashing and duplicate-account protection</li>
            <li>Google OAuth 2.0 sign-in with permanent role binding</li>
            <li>Secure HTTP-only session management and CSRF protection</li>
          </ul>
        </div>

        <div className="auth-aside-footer">
          OrderFlow Messaging Platform
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-card-header">
            {portalRole && (
              <span className={`role-badge ${isConsumer ? "role-badge-consumer" : "role-badge-producer"}`}>
                {isConsumer ? "Consumer Access" : "Producer Access"}
              </span>
            )}
            <h1 className="auth-title">{title}</h1>
            <p className="auth-subtitle">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
