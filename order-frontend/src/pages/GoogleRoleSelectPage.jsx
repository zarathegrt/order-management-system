import { useState } from "react";
import AuthLayout from "../components/AuthLayout.jsx";
import { IconRadio, IconSend } from "../components/Icons.jsx";
import { logoutUser, selectGoogleRole } from "../lib/api.js";

/**
 * Shown once to newly signed-in Google OAuth users whose account has no role yet.
 * Role assignment is permanent and cannot be changed on subsequent logins.
 */
export default function GoogleRoleSelectPage({
  user,
  onRoleAssigned,
  onLogout,
  onNavigate,
}) {
  const [selectedRole, setSelectedRole] = useState("PRODUCER");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const updatedUser = await selectGoogleRole(selectedRole);
      onRoleAssigned(updatedUser);
    } catch (err) {
      setError(err.message || "Could not complete registration. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    await logoutUser();
    onLogout();
  };

  return (
    <AuthLayout
      portalRole={selectedRole}
      title="Select Your Role"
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
        changed simply by signing in again.
      </div>

      <form className="auth-form" onSubmit={handleConfirm}>
        <div className="role-cards-stack">
          <button
            type="button"
            className={`role-card-choice ${selectedRole === "PRODUCER" ? "selected producer" : ""}`}
            onClick={() => setSelectedRole("PRODUCER")}
            disabled={submitting}
          >
            <span className="portal-card-icon portal-card-icon-producer">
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
            className={`role-card-choice ${selectedRole === "CONSUMER" ? "selected consumer" : ""}`}
            onClick={() => setSelectedRole("CONSUMER")}
            disabled={submitting}
          >
            <span className="portal-card-icon portal-card-icon-consumer">
              <IconRadio />
            </span>
            <div>
              <div className="role-choice-title">Consumer</div>
              <div className="role-choice-desc">
                Stream and inspect live messages received from the Kafka orders topic.
              </div>
            </div>
          </button>
        </div>

        <button
          type="submit"
          className={`btn btn-full ${selectedRole === "CONSUMER" ? "btn-consumer" : "btn-primary"}`}
          disabled={submitting}
        >
          {submitting && <span className="spinner spinner-sm spinner-light" />}
          {submitting
            ? "Completing registration..."
            : `Continue as ${selectedRole === "CONSUMER" ? "Consumer" : "Producer"}`}
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-full"
          onClick={handleCancel}
          disabled={submitting}
        >
          Cancel and Sign Out
        </button>
      </form>
    </AuthLayout>
  );
}
