import { useCallback, useEffect, useState } from "react";
import {
  ensureCsrfToken,
  fetchAuthConfig,
  fetchCurrentUser,
  logoutUser,
} from "./lib/api.js";
import LoginPage from "./pages/LoginPage.jsx";
import SignupPage from "./pages/SignupPage.jsx";
import GoogleRoleSelectPage from "./pages/GoogleRoleSelectPage.jsx";
import ProducerDashboard from "./pages/ProducerDashboard.jsx";
import ConsumerDashboard from "./pages/ConsumerDashboard.jsx";
import AdminInventoryDashboard from "./pages/AdminInventoryDashboard.jsx";
import AccessDeniedPage from "./pages/AccessDeniedPage.jsx";

function dashboardPathForRole(role) {
  if (role === "ADMIN") return "/admin/inventory";
  return role === "CONSUMER" ? "/consumer/dashboard" : "/producer/dashboard";
}

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname || "/");
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);
  const [flashMessage, setFlashMessage] = useState("");

  const navigate = useCallback((nextPath, { replace = false } = {}) => {
    if (replace) {
      window.history.replaceState({}, "", nextPath);
    } else if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
    }
    setPath(nextPath);
    window.scrollTo(0, 0);
  }, []);

  // Sync with browser Back / Forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setPath(window.location.pathname || "/");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Bootstrap CSRF cookie, auth config, and current session on startup
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await ensureCsrfToken().catch(() => {});
        const [config, currentUser] = await Promise.all([
          fetchAuthConfig().catch(() => ({ googleOAuthEnabled: false })),
          fetchCurrentUser().catch(() => null),
        ]);
        if (!active) return;
        setGoogleOAuthEnabled(Boolean(config?.googleOAuthEnabled));
        setUser(currentUser);
      } finally {
        if (active) setAuthReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleLoginSuccess = useCallback(
    (loggedInUser) => {
      setFlashMessage("");
      setUser(loggedInUser);
      if (loggedInUser.needsRoleSelection || !loggedInUser.role) {
        navigate("/complete-google-signup", { replace: true });
      } else {
        navigate(dashboardPathForRole(loggedInUser.role), { replace: true });
      }
    },
    [navigate]
  );

  const handleSignupSuccess = useCallback(
    (role, message) => {
      setFlashMessage(message);
      navigate(role === "CONSUMER" ? "/login/consumer" : "/login/producer", {
        replace: true,
      });
    },
    [navigate]
  );

  const handleRoleAssigned = useCallback(
    (updatedUser) => {
      setUser(updatedUser);
      navigate(dashboardPathForRole(updatedUser.role), { replace: true });
    },
    [navigate]
  );

  const handleLogout = useCallback(async () => {
    await logoutUser();
    setUser(null);
    setFlashMessage("");
    navigate("/", { replace: true });
  }, [navigate]);

  const handleUnauthorized = useCallback(() => {
    setUser(null);
    setFlashMessage("");
    navigate("/login", { replace: true });
  }, [navigate]);

  if (!authReady) {
    return (
      <div className="boot-screen">
        <div className="spinner" />
        <p>Checking session...</p>
      </div>
    );
  }

  // If a Google OAuth user has signed in but not yet selected a permanent role
  if (user && (user.needsRoleSelection || !user.role)) {
    return (
      <GoogleRoleSelectPage
        user={user}
        onRoleAssigned={handleRoleAssigned}
        onLogout={handleLogout}
        onNavigate={navigate}
      />
    );
  }

  const renderLogin = (initialRole) => (
    <LoginPage
      initialRole={initialRole}
      googleOAuthEnabled={googleOAuthEnabled}
      onLoginSuccess={handleLoginSuccess}
      onNavigate={navigate}
      flashMessage={flashMessage}
      onClearFlash={() => setFlashMessage("")}
    />
  );

  // Direct route matching with strict client-side guards (backed by Spring Security on the server)
  if (path === "/producer/dashboard") {
    if (!user) return renderLogin("PRODUCER");
    if (user.role !== "PRODUCER") {
      return (
        <AccessDeniedPage
          requiredRole="PRODUCER"
          userRole={user.role}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      );
    }
    return (
      <ProducerDashboard
        user={user}
        onLogout={handleLogout}
        onUnauthorized={handleUnauthorized}
      />
    );
  }

  if (path === "/consumer/dashboard") {
    if (!user) return renderLogin("CONSUMER");
    if (user.role !== "CONSUMER") {
      return (
        <AccessDeniedPage
          requiredRole="CONSUMER"
          userRole={user.role}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      );
    }
    return (
      <ConsumerDashboard
        user={user}
        onLogout={handleLogout}
        onUnauthorized={handleUnauthorized}
      />
    );
  }

  if (path === "/admin/inventory") {
    if (!user) return renderLogin("ADMIN");
    if (user.role !== "ADMIN") {
      return (
        <AccessDeniedPage
          requiredRole="ADMIN"
          userRole={user.role}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      );
    }
    return (
      <AdminInventoryDashboard
        user={user}
        onLogout={handleLogout}
        onUnauthorized={handleUnauthorized}
      />
    );
  }

  if (path === "/login/admin") {
    if (user) {
      return user.role === "ADMIN" ? (
        <AdminInventoryDashboard
          user={user}
          onLogout={handleLogout}
          onUnauthorized={handleUnauthorized}
        />
      ) : (
        <AccessDeniedPage
          requiredRole="ADMIN"
          userRole={user.role}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      );
    }
    return renderLogin("ADMIN");
  }

  if (path === "/login/producer") {
    if (user) {
      return user.role === "PRODUCER" ? (
        <ProducerDashboard
          user={user}
          onLogout={handleLogout}
          onUnauthorized={handleUnauthorized}
        />
      ) : (
        <AccessDeniedPage
          requiredRole="PRODUCER"
          userRole={user.role}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      );
    }
    return renderLogin("PRODUCER");
  }

  if (path === "/login/consumer") {
    if (user) {
      return user.role === "CONSUMER" ? (
        <ConsumerDashboard
          user={user}
          onLogout={handleLogout}
          onUnauthorized={handleUnauthorized}
        />
      ) : (
        <AccessDeniedPage
          requiredRole="CONSUMER"
          userRole={user.role}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      );
    }
    return renderLogin("CONSUMER");
  }

  if (path === "/signup" || path === "/signup/producer") {
    return (
      <SignupPage
        defaultRole="PRODUCER"
        googleOAuthEnabled={googleOAuthEnabled}
        onSignupSuccess={handleSignupSuccess}
        onNavigate={navigate}
      />
    );
  }

  if (path === "/signup/consumer") {
    return (
      <SignupPage
        defaultRole="CONSUMER"
        googleOAuthEnabled={googleOAuthEnabled}
        onSignupSuccess={handleSignupSuccess}
        onNavigate={navigate}
      />
    );
  }

  // Signed-in users visiting "/" or "/login" go straight to their authorized dashboard
  if (user) {
    if (user.role === "ADMIN") {
      return (
        <AdminInventoryDashboard
          user={user}
          onLogout={handleLogout}
          onUnauthorized={handleUnauthorized}
        />
      );
    }
    return user.role === "CONSUMER" ? (
      <ConsumerDashboard
        user={user}
        onLogout={handleLogout}
        onUnauthorized={handleUnauthorized}
      />
    ) : (
      <ProducerDashboard
        user={user}
        onLogout={handleLogout}
        onUnauthorized={handleUnauthorized}
      />
    );
  }

  // Unified login experience for "/", "/login", "/complete-google-signup", and any fallback route
  return renderLogin("PRODUCER");
}
