import {
  IconArrowRight,
  IconBox,
  IconRadio,
  IconSend,
  IconShield,
} from "../components/Icons.jsx";

export default function LandingPage({ onNavigate }) {
  return (
    <div className="landing-shell">
      <header className="landing-header">
        <div className="landing-brand">
          <span className="brand-mark">
            <IconBox />
          </span>
          <div>
            <div className="landing-brand-name">OrderFlow</div>
            <div className="landing-brand-sub">Spring Boot · Apache Kafka · React</div>
          </div>
        </div>
        <span className="landing-security-tag">
          <IconShield />
          Secured by Spring Security
        </span>
      </header>

      <main className="landing-main">
        <div className="landing-hero">
          <h1 className="landing-title">
            Choose your OrderFlow workspace
          </h1>
          <p className="landing-subtitle">
            Producer and Consumer accounts have separate login portals and strict
            role-based access to the Kafka <code>orders</code> topic.
          </p>
        </div>

        <section className="portal-grid" aria-label="Available portals">
          <article className="portal-card">
            <div className="portal-card-icon portal-card-icon-producer">
              <IconSend />
            </div>
            <span className="role-badge role-badge-producer">Producer Role</span>
            <h2 className="portal-card-title">Producer Portal</h2>
            <p className="portal-card-desc">
              Create, inspect, and delete customer orders while publishing order
              event messages directly to the Apache Kafka <code>orders</code> topic.
            </p>
            <div className="portal-card-actions">
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={() => onNavigate("/login/producer")}
              >
                Producer Sign In
                <IconArrowRight />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-full"
                onClick={() => onNavigate("/signup/producer")}
              >
                Create Producer Account
              </button>
            </div>
          </article>

          <article className="portal-card">
            <div className="portal-card-icon portal-card-icon-consumer">
              <IconRadio />
            </div>
            <span className="role-badge role-badge-consumer">Consumer Role</span>
            <h2 className="portal-card-title">Consumer Portal</h2>
            <p className="portal-card-desc">
              Monitor live messages received from the Apache Kafka <code>orders</code>{" "}
              topic in real time through a secure Server-Sent Events (SSE) stream.
            </p>
            <div className="portal-card-actions">
              <button
                type="button"
                className="btn btn-consumer btn-full"
                onClick={() => onNavigate("/login/consumer")}
              >
                Consumer Sign In
                <IconArrowRight />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-full"
                onClick={() => onNavigate("/signup/consumer")}
              >
                Create Consumer Account
              </button>
            </div>
          </article>
        </section>
      </main>
    </div>
  );
}
