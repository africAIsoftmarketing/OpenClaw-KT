// Shared helpers for acceptance tests. Uses native fetch (Node 20+).
const BASE = () => process.env.BASE_URL || "http://localhost:3000";

async function login(password = process.env.DASHBOARD_PASSWORD) {
  const r = await fetch(`${BASE()}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body };
}

async function authed(method, path, body) {
  const { body: loginBody } = await login();
  const token = loginBody.token;
  const r = await fetch(`${BASE()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let payload;
  const text = await r.text();
  try { payload = JSON.parse(text); } catch { payload = text; }
  return { status: r.status, body: payload, token };
}

async function get(path) { return authed("GET", path); }
async function post(path, body) { return authed("POST", path, body); }
async function put(path, body) { return authed("PUT", path, body); }

// Checks middleware is alive; skips suite gracefully otherwise
async function ensureServer() {
  try {
    const r = await fetch(`${BASE()}/api/backends/health`, { signal: AbortSignal.timeout(5000) });
    return r.status < 600;
  } catch {
    return false;
  }
}

module.exports = { BASE, login, get, post, put, ensureServer };
