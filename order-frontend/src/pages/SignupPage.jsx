import { useEffect, useState } from "react";
import AuthLayout from "../components/AuthLayout.jsx";
import PasswordField from "../components/PasswordField.jsx";
import RoleToggle from "../components/RoleToggle.jsx";
import { IconGoogle } from "../components/Icons.jsx";
import { GOOGLE_OAUTH_URL, registerUser } from "../lib/api.js";
import { OAUTH_ROLE_KEY } from "./LoginPage.jsx";

const USERNAME_REGEX = /^[A-Za-z0-9._-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignupPage({
  defaultRole,
  googleOAuthEnabled,
  onSignupSuccess,
  onNavigate,
}) {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState(defaultRole || "PRODUCER");

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isConsumer = role === "CONSUMER";
  const roleLabel = isConsumer ? "Consumer" : "Producer";
  const loginPath = isConsumer ? "/login/consumer" : "/login/producer";

  useEffect(() => {
    if (defaultRole === "PRODUCER" || defaultRole === "CONSUMER") {
      setRole(defaultRole);
    }
  }, [defaultRole]);

  const validate = () => {
    const next = {};
    if (name.trim().length < 2) {
      next.name = "Full name must be at least 2 characters.";
    }
    if (username.trim().length < 3 || username.trim().length > 50) {
      next.username = "Username must be between 3 and 50 characters.";
    } else if (!USERNAME_REGEX.test(username.trim())) {
      next.username =
        "Only letters, numbers, dots, underscores, and hyphens are allowed.";
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      next.email = "Please enter a valid email address.";
    }
    if (password.length < 8) {
      next.password = "Password must be at least 8 characters long.";
    }
    if (confirmPassword !== password) {
      next.confirmPassword = "Passwords do not match.";
    }
    if (role !== "PRODUCER" && role !== "CONSUMER") {
      next.role = "Please select either Producer or Consumer.";
    }
    return next;
  };

  const clearFieldError = (field) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleRoleChange = (nextRole) => {
    if (nextRole === role || submitting) return;
    setRole(nextRole);
    clearFieldError("role");
    if (window.location.pathname.startsWith("/signup/")) {
      window.history.replaceState(
        {},
        "",
        nextRole === "CONSUMER" ? "/signup/consumer" : "/signup/producer"
      );
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      await registerUser({
        name: name.trim(),
        username: username.trim(),
        email: email.trim(),
        password,
        role,
      });
      onSignupSuccess(
        role,
        `Account created successfully for ${roleLabel} access. Please sign in.`
      );
    } catch (err) {
      if (err.fields && Object.keys(err.fields).length > 0) {
        setErrors(err.fields);
      }
      setFormError(err.message || "Could not create account. Please try again.");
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
    try {
      sessionStorage.setItem(OAUTH_ROLE_KEY, role);
    } catch {
      // Ignore storage errors
    }
    window.location.href = GOOGLE_OAUTH_URL;
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Register once and choose your permanent OrderFlow role."
      onNavigate={onNavigate}
      wide
    >
      <div className="auth-role-wrap">
        <RoleToggle
          value={role}
          onChange={handleRoleChange}
          disabled={submitting}
          ariaLabel="Sign up as Producer or Consumer"
        />
        <p className="auth-role-caption">
          {isConsumer
            ? "Stream and inspect live events from the Kafka orders topic."
            : "Create, manage, and publish order events to Kafka."}
        </p>
        {errors.role && <span className="form-error">{errors.role}</span>}
      </div>

      {formError && (
        <div className="alert alert-error auth-alert" role="alert">
          <div className="alert-content">{formError}</div>
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label className="form-label" htmlFor="signup-name">
            Full name
          </label>
          <input
            id="signup-name"
            type="text"
            className={`form-input auth-input ${errors.name ? "invalid" : ""}`}
            placeholder="Jane Doe"
            value={name}
            autoComplete="name"
            disabled={submitting}
            onChange={(e) => {
              setName(e.target.value);
              clearFieldError("name");
            }}
          />
          {errors.name && <span className="form-error">{errors.name}</span>}
        </div>

        <div className="auth-row-2">
          <div className="form-group">
            <label className="form-label" htmlFor="signup-username">
              Username
            </label>
            <input
              id="signup-username"
              type="text"
              className={`form-input auth-input ${errors.username ? "invalid" : ""}`}
              placeholder="janedoe"
              value={username}
              autoComplete="username"
              disabled={submitting}
              onChange={(e) => {
                setUsername(e.target.value);
                clearFieldError("username");
              }}
            />
            {errors.username && (
              <span className="form-error">{errors.username}</span>
            )}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="signup-email">
              Email address
            </label>
            <input
              id="signup-email"
              type="email"
              className={`form-input auth-input ${errors.email ? "invalid" : ""}`}
              placeholder="name@company.com"
              value={email}
              autoComplete="email"
              disabled={submitting}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError("email");
              }}
            />
            {errors.email && <span className="form-error">{errors.email}</span>}
          </div>
        </div>

        <PasswordField
          id="signup-password"
          label="Password"
          placeholder="Minimum 8 characters"
          value={password}
          error={errors.password}
          disabled={submitting}
          autoComplete="new-password"
          hint="At least 8 characters. Secured with BCrypt hashing."
          onChange={(e) => {
            setPassword(e.target.value);
            clearFieldError("password");
          }}
        />

        <PasswordField
          id="signup-confirm-password"
          label="Confirm password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          error={errors.confirmPassword}
          disabled={submitting}
          autoComplete="new-password"
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            clearFieldError("confirmPassword");
          }}
        />

        <button
          type="submit"
          className={`btn auth-submit-btn btn-full ${
            isConsumer ? "btn-navy" : "btn-primary"
          }`}
          disabled={submitting}
        >
          {submitting && <span className="spinner spinner-sm spinner-light" />}
          {submitting ? "Creating account..." : `Sign up as ${roleLabel}`}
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

      <div className="auth-links">
        <p>
          Already have an account?{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => onNavigate(loginPath)}
          >
            Sign in
          </button>
        </p>
      </div>
    </AuthLayout>
  );
}
