// Same-origin relative paths go through Vite's proxy to Spring Boot (localhost:8080)
// so HTTP-only session cookies, CSRF tokens, and SSE streams work seamlessly.
export const BACKEND_ORIGIN = "http://localhost:8080";
export const GOOGLE_OAUTH_URL = `${BACKEND_ORIGIN}/oauth2/authorization/google`;

let cachedCsrfToken = null;
let cachedCsrfHeader = "X-XSRF-TOKEN";

function readCookie(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export async function ensureCsrfToken({ forceRefresh = false } = {}) {
  if (!forceRefresh) {
    const cookieToken = readCookie("XSRF-TOKEN");
    if (cookieToken) {
      cachedCsrfToken = cookieToken;
      return { token: cookieToken, headerName: cachedCsrfHeader };
    }
    if (cachedCsrfToken) {
      return { token: cachedCsrfToken, headerName: cachedCsrfHeader };
    }
  }

  const response = await fetch("/api/auth/csrf", {
    method: "GET",
    credentials: "include",
  });
  if (!response.ok) {
    throw new Error("Could not initialize security token. Ensure Spring Boot is running.");
  }
  const data = await response.json();
  cachedCsrfToken = data.token;
  cachedCsrfHeader = data.headerName || "X-XSRF-TOKEN";
  return { token: cachedCsrfToken, headerName: cachedCsrfHeader };
}

export async function apiRequest(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { ...(options.headers || {}) };

  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const { token, headerName } = await ensureCsrfToken();
    headers[headerName] = token;
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

  // If CSRF token became stale (e.g. after logout/login session rotation), refresh once and retry
  if (response.status === 403 && ["POST", "PUT", "PATCH", "DELETE"].includes(method) && !options._csrfRetried) {
    const cloned = response.clone();
    const errBody = await cloned.json().catch(() => null);
    if (!errBody || !errBody.error || /csrf/i.test(errBody.error)) {
      const { token, headerName } = await ensureCsrfToken({ forceRefresh: true });
      headers[headerName] = token;
      const retryResponse = await fetch(path, {
        ...options,
        method,
        headers,
        credentials: "include",
      });
      return parseResponse(retryResponse);
    }
  }

  return parseResponse(response);
}

async function parseResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    const error = new Error(
      data?.error || `Request failed (HTTP ${response.status}).`
    );
    error.status = response.status;
    error.fields = data?.fields || {};
    throw error;
  }

  return data;
}

export async function fetchAuthConfig() {
  return apiRequest("/api/auth/config");
}

export async function fetchCurrentUser() {
  const response = await fetch("/api/auth/me", { credentials: "include" });
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Could not check session (HTTP ${response.status}).`);
  }
  return response.json();
}

export async function registerUser(payload) {
  return apiRequest("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function loginUser({ username, password, expectedRole }) {
  return apiRequest("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password, expectedRole }),
  });
}

export async function selectGoogleRole(role) {
  return apiRequest("/api/auth/google/select-role", {
    method: "POST",
    body: JSON.stringify({ role }),
  });
}

export async function logoutUser() {
  try {
    await apiRequest("/api/auth/logout", { method: "POST" });
  } finally {
    cachedCsrfToken = null;
  }
}
