import { useState } from "react";
import AuthLayout from "../components/AuthLayout.jsx";
import { IconRadio, IconSend } from "../components/Icons.jsx";
import { selectGoogleRole } from "../lib/api.js";
import { OAUTH_ROLE_KEY } from "./LoginPage.jsx";

function getPreferredOAuthRole() {
  try {
    const stored = sessionStorage.getItem(OAUTH_ROLE_KEY);
    if (stored === "CONSUMER" || stored === "PRODUCER") {
      return stored;
    }
  } catch {
    // Ignore storage errors
  }
  return "PRODUCER";
}

function clearPreferredOAuthRole() {
  try {
    sessionStorage.removeItem(OAUTH_ROLE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Shown once to newly signed-in Google OAuth users whose account has no role yet.
 * Preselects the role chosen on the login/signup card, and locks it permanently once confirmed.
 */
export default function GoogleRoleSelectPage({
  user,
  onRoleAssigned,
  onLogout,
  onNavigate,
}) {
  const [selectedRole, setSelectedRole] = useState(getPreferredOAuthRole);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isConsumer = selectedRole === "CONSUMER";

  const handleConfirm = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const updatedUser = await selectGoogleRole(selectedRole);
      clearPreferredOAuthRole();
      onRoleAssigned(updatedUser);
    } catch (err) {
      setError(
        err.message || "Could not complete registration. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    clearPreferredOAuthRole();
    await onLogout();
  };

  return (
    <AuthLayout
      title="Select your role"
      subtitle={`Welcome, ${user.name}. Choose how you will use OrderFlow with ${user.email}.`}
      onNavigate={onNavigate}
    >
      {error && (
        <div className="alert alert-error auth-alert" role="alert">
          <div className="alert-content">{error}</div>
        </div>
      )}

      <div className="info-banner">
        Your role is permanently linked to your Google account and cannot be
        changed by signing in again.
      </div>

      <form className="auth-form" onSubmit={handleConfirm}>
        <div className="role-cards-stack">
          <button
            type="button"
            className={`role-card-choice ${
              !isConsumer ? "selected producer" : ""
            }`}
            onClick={() => setSelectedRole("PRODUCER")}
            disabled={submitting}
          >
            <span className="role-choice-icon role-choice-icon-producer">
              <IconSend />
            </span>
            <div>
              <div className="role-choice-title">Producer</div>
              <div className="role-choice-desc">
                Create, view, and delete orders and publish events to Kafka.
              </div>
            </div>
          </button>

          <button
            type="button"
            className={`role-card-choice ${
              isConsumer ? "selected consumer" : ""
            }`}
            onClick={() => setSelectedRole("CONSUMER")}
            disabled={submitting}
          >
            <span className="role-choice-icon role-choice-icon-consumer">
              <IconRadio />
            </span>
            <div>
              <div className="role-choice-title">Consumer</div>
              <div className="role-choice-desc">
                Stream and inspect live messages from the Kafka orders topic.
              </div>
            </div>
          </button>
        </div>

        <button
          type="submit"
          className={`btn auth-submit-btn btn-full ${
            isConsumer ? "btn-navy" : "btn-primary"
          }`}
          disabled={submitting}
        >
          {submitting && <span className="spinner spinner-sm spinner-light" />}
          {submitting
            ? "Completing registration..."
            : `Continue as ${isConsumer ? "Consumer" : "Producer"}`}
        </button>

        <button
          type="button"
          className="btn btn-secondary auth-google-btn btn-full"
          onClick={handleCancel}
          disabled={submitting}
        >
          Cancel and sign out
        </button>
      </form>
    </AuthLayout>
  );
}
