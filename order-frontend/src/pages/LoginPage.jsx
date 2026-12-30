import { useEffect, useState } from "react";
import AuthLayout from "../components/AuthLayout.jsx";
import PasswordField from "../components/PasswordField.jsx";
import RoleToggle from "../components/RoleToggle.jsx";
import { IconGoogle } from "../components/Icons.jsx";
import { GOOGLE_OAUTH_URL, loginUser } from "../lib/api.js";

const REMEMBER_KEY = "orderflow_remembered_login";
export const OAUTH_ROLE_KEY = "orderflow_oauth_role";

function readRemembered() {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return {
        email: typeof parsed.email === "string" ? parsed.email : "",
        role: parsed.role === "CONSUMER" ? "CONSUMER" : "PRODUCER",
      };
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export default function LoginPage({
  initialRole,
  googleOAuthEnabled,
  onLoginSuccess,
  onNavigate,
  flashMessage,
  onClearFlash,
}) {
  const remembered = readRemembered();
  const [role, setRole] = useState(
    initialRole || remembered?.role || "PRODUCER"
  );
  const [email, setEmail] = useState(remembered?.email || "");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(Boolean(remembered?.email));
  const [showForgotInfo, setShowForgotInfo] = useState(false);

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isConsumer = role === "CONSUMER";
  const isAdmin = role === "ADMIN";
  const roleLabel = isAdmin ? "Admin" : isConsumer ? "Consumer" : "Producer";
  const signupPath = isConsumer ? "/signup/consumer" : "/signup/producer";

  // Keep selected role in sync when routed directly to /login/producer, /login/consumer, or /login/admin
  useEffect(() => {
    if (initialRole === "PRODUCER" || initialRole === "CONSUMER" || initialRole === "ADMIN") {
      setRole(initialRole);
    }
  }, [initialRole]);

  // Surface Google OAuth redirect errors if present in the URL query string
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("oauthError");
    if (oauthError) {
      setFormError(oauthError);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleRoleChange = (nextRole) => {
    if (nextRole === role || submitting) return;
    setRole(nextRole);
    setFormError("");
    if (window.location.pathname.startsWith("/login/")) {
      window.history.replaceState(
        {},
        "",
        nextRole === "CONSUMER" ? "/login/consumer" : "/login/producer"
      );
    }
  };

  const validate = () => {
    const next = {};
    if (!email.trim()) {
      next.email = "Please enter your email address.";
    }
    if (!password) {
      next.password = "Please enter your password.";
    }
    return next;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    setShowForgotInfo(false);
    if (onClearFlash) onClearFlash();

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const trimmedEmail = email.trim();
      const user = await loginUser({
        username: trimmedEmail,
        password,
        expectedRole: role,
      });

      try {
        if (rememberMe) {
          localStorage.setItem(
            REMEMBER_KEY,
            JSON.stringify({ email: trimmedEmail, role })
          );
        } else {
          localStorage.removeItem(REMEMBER_KEY);
        }
      } catch {
        // Ignore storage errors
      }

      onLoginSuccess(user);
    } catch (err) {
      setFormError(
        err.message || "Unable to sign in. Please check your credentials."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = () => {
    setFormError("");
    setShowForgotInfo(false);
    if (!googleOAuthEnabled) {
      setFormError(
        "Google OAuth 2.0 is not configured yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables and restart Spring Boot."
      );
      return;
    }
    try {
      sessionStorage.setItem(OAUTH_ROLE_KEY, role);
    } catch {
      // Ignore storage errors
    }
    window.location.href = GOOGLE_OAUTH_URL;
  };

  return (
    <AuthLayout
      subtitle={
        isAdmin
          ? "Sign in with an Administrator account to manage OrderFlow inventory."
          : "Sign in to continue to OrderFlow."
      }
      onNavigate={onNavigate}
    >
      {!isAdmin && (
        <div className="auth-role-wrap">
          <RoleToggle
            value={role}
            onChange={handleRoleChange}
            disabled={submitting}
            ariaLabel="Sign in as Producer or Consumer"
          />
        </div>
      )}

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

      {showForgotInfo && (
        <div className="auth-info-box" role="status">
          <p>
            Self-service password reset isn&apos;t enabled yet. Contact your
            OrderFlow administrator to reset a local password, or use{" "}
            <strong>Continue with Google</strong> if you registered with Google.
          </p>
          <button
            type="button"
            className="auth-info-dismiss"
            onClick={() => setShowForgotInfo(false)}
          >
            Dismiss
          </button>
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label className="form-label" htmlFor="login-email">
            Email address
          </label>
          <input
            id="login-email"
            type="text"
            inputMode="email"
            className={`form-input auth-input ${errors.email ? "invalid" : ""}`}
            placeholder="name@company.com"
            value={email}
            autoComplete="username"
            autoFocus={!email}
            disabled={submitting}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) {
                setErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
          />
          {errors.email && <span className="form-error">{errors.email}</span>}
        </div>

        <PasswordField
          id="login-password"
          label="Password"
          placeholder="Enter your password"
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

        <div className="auth-options-row">
          <label className="auth-checkbox-label">
            <input
              type="checkbox"
              className="auth-checkbox"
              checked={rememberMe}
              disabled={submitting}
              onChange={(e) => setRememberMe(e.target.checked)}
            />
            <span>Remember me</span>
          </label>

          <button
            type="button"
            className="text-link auth-forgot-link"
            disabled={submitting}
            onClick={() => setShowForgotInfo((prev) => !prev)}
          >
            Forgot password?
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
          {submitting ? "Signing in..." : `Login as ${roleLabel}`}
        </button>
      </form>

      <div className="auth-divider">
        <span>or</span>
      </div>

      <button
        type="button"
        className="btn btn-google auth-google-btn btn-full"
        onClick={handleGoogleSignIn}
        disabled={submitting}
      >
        <IconGoogle />
        <span>Continue with Google</span>
      </button>

      {!googleOAuthEnabled && (
        <p className="oauth-note">
          Google Sign-In requires <code>GOOGLE_CLIENT_ID</code> and{" "}
          <code>GOOGLE_CLIENT_SECRET</code> on the backend.
        </p>
      )}

      <div className="auth-links">
        {isAdmin ? (
          <p>
            Producer or Consumer?{" "}
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setRole("PRODUCER");
                onNavigate("/login/producer");
              }}
            >
              Back to User Sign In
            </button>
          </p>
        ) : (
          <>
            <p>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                className="text-link"
                onClick={() => onNavigate(signupPath)}
              >
                Sign up
              </button>
            </p>
            <p className="auth-admin-link-row">
              Inventory administrator?{" "}
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setRole("ADMIN");
                  onNavigate("/login/admin");
                }}
              >
                Admin Sign In
              </button>
            </p>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
