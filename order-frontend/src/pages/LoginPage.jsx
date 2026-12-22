import { useEffect, useState } from "react";
import AuthLayout from "../components/AuthLayout.jsx";
import PasswordField from "../components/PasswordField.jsx";
import { IconGoogle } from "../components/Icons.jsx";
import { GOOGLE_OAUTH_URL, loginUser } from "../lib/api.js";

export default function LoginPage({
  portalRole,
  googleOAuthEnabled,
  onLoginSuccess,
  onNavigate,
  flashMessage,
  onClearFlash,
}) {
  const isConsumer = portalRole === "CONSUMER";
  const portalLabel = isConsumer ? "Consumer" : "Producer";
  const signupPath = isConsumer ? "/signup/consumer" : "/signup/producer";
  const otherLoginPath = isConsumer ? "/login/producer" : "/login/consumer";
  const otherPortalLabel = isConsumer ? "Producer" : "Consumer";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Surface Google OAuth redirect errors if present in the URL query string
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("oauthError");
    if (oauthError) {
      setFormError(oauthError);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const validate = () => {
    const next = {};
    if (!username.trim()) {
      next.username = "Please enter your username or email.";
    }
    if (!password) {
      next.password = "Please enter your password.";
    }
    return next;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    if (onClearFlash) onClearFlash();

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const user = await loginUser({
        username: username.trim(),
        password,
        expectedRole: portalRole,
      });
      onLoginSuccess(user);
    } catch (err) {
      setFormError(err.message || "Unable to sign in. Please check your credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = () => {
    setFormError("");
    if (!googleOAuthEnabled) {
      setFormError(
        "Google OAuth 2.0 is not configured yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables and restart Spring Boot."
      );
      return;
    }
    window.location.href = GOOGLE_OAUTH_URL;
  };

  return (
    <AuthLayout
      portalRole={portalRole}
      title={`${portalLabel} Sign In`}
      subtitle={
        isConsumer
          ? "Sign in to view real-time Kafka order events."
          : "Sign in to manage orders and publish Kafka events."
      }
      onNavigate={onNavigate}
    >
      {flashMessage && (
        <div className="alert alert-success auth-alert" role="status">
          <div className="alert-content">{flashMessage}</div>
        </div>
      )}

      {formError && (
        <div className="alert alert-error auth-alert" role="alert">
          <div className="alert-content">{formError}</div>
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label className="form-label" htmlFor={`${portalLabel.toLowerCase()}-username`}>
            Username or Email
          </label>
          <input
            id={`${portalLabel.toLowerCase()}-username`}
            type="text"
            className={`form-input ${errors.username ? "invalid" : ""}`}
            placeholder="Enter your username"
            value={username}
            autoComplete="username"
            autoFocus
            disabled={submitting}
            onChange={(e) => {
              setUsername(e.target.value);
              if (errors.username) {
                setErrors((prev) => ({ ...prev, username: undefined }));
              }
            }}
          />
          {errors.username && <span className="form-error">{errors.username}</span>}
        </div>

        <PasswordField
          id={`${portalLabel.toLowerCase()}-password`}
          label="Password"
          value={password}
          error={errors.password}
          disabled={submitting}
          autoComplete="current-password"
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) {
              setErrors((prev) => ({ ...prev, password: undefined }));
            }
          }}
        />

        <button
          type="submit"
          className={`btn btn-full ${isConsumer ? "btn-consumer" : "btn-primary"}`}
          disabled={submitting}
        >
          {submitting && <span className="spinner spinner-sm spinner-light" />}
          {submitting ? "Signing in..." : `Sign In as ${portalLabel}`}
        </button>
      </form>

      <div className="auth-divider">
        <span>or</span>
      </div>

      <button
        type="button"
        className="btn btn-google btn-full"
        onClick={handleGoogleSignIn}
        disabled={submitting}
      >
        <IconGoogle />
        Continue with Google
      </button>

      {!googleOAuthEnabled && (
        <p className="oauth-note">
          Google Sign-In requires <code>GOOGLE_CLIENT_ID</code> and{" "}
          <code>GOOGLE_CLIENT_SECRET</code> on the backend.
        </p>
      )}

      <div className="auth-links">
        <p>
          New to OrderFlow?{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => onNavigate(signupPath)}
          >
            Create a {portalLabel} account
          </button>
        </p>
        <p className="auth-switch-portal">
          Need the {otherPortalLabel} portal instead?{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => onNavigate(otherLoginPath)}
          >
            Go to {otherPortalLabel} Sign In
          </button>
        </p>
      </div>
    </AuthLayout>
  );
}
