// Real-only Droplet client. No fallbacks, no mocks. Always throws on failure.

const DROPLET_URL = () => process.env.DROPLET_URL || "";
const DROPLET_SECRET = () => process.env.DROPLET_SECRET || "";

function assertConfigured() {
  if (!DROPLET_URL()) {
    const err = new Error("DROPLET_URL not configured");
    err.code = "DROPLET_NOT_CONFIGURED";
    throw err;
  }
}

function headers() {
  return {
    "Content-Type": "application/json",
    "X-OpenClaw-Secret": DROPLET_SECRET(),
  };
}

async function handle(r, path) {
  if (!r.ok) {
    let detail;
    try { detail = (await r.json()).detail || (await r.text()); }
    catch { detail = `HTTP ${r.status}`; }
    const err = new Error(`Droplet ${path} → ${r.status}: ${detail}`);
    err.status = r.status;
    err.detail = detail;
    throw err;
  }
  return r.json();
}

export async function dropletGet(path) {
  assertConfigured();
  const r = await fetch(`${DROPLET_URL()}${path}`, { headers: headers(), cache: "no-store" });
  return handle(r, path);
}

export async function dropletPost(path, body = {}) {
  assertConfigured();
  const r = await fetch(`${DROPLET_URL()}${path}`, {
    method: "POST", headers: headers(), body: JSON.stringify(body),
  });
  return handle(r, path);
}

export async function dropletPut(path, body = {}) {
  assertConfigured();
  const r = await fetch(`${DROPLET_URL()}${path}`, {
    method: "PUT", headers: headers(), body: JSON.stringify(body),
  });
  return handle(r, path);
}

export function errorResponse(NextResponse, err, defaultStatus = 502) {
  if (err.code === "DROPLET_NOT_CONFIGURED") {
    return NextResponse.json({
      error: "Backend not configured",
      detail: err.message || String(err),
    }, { status: 503 });
  }
  // Any 4xx coming FROM the Droplet (secret mismatch, missing endpoint, etc.) is a
  // bad-gateway condition from the dashboard user's perspective — surface as 502 with
  // the original Droplet status embedded in `droplet_status`, so the UI can show a
  // meaningful hint (e.g. "401 → secret mismatch").
  const dropletStatus = err.status;
  const status =
    dropletStatus && dropletStatus >= 400 && dropletStatus < 500
      ? 502
      : (dropletStatus || defaultStatus);
  const payload = {
    error: "Backend unavailable",
    detail: err.message || String(err),
    droplet_status: dropletStatus || null,
  };
  console.error("[OpenClaw] Real call failed:", payload);
  return NextResponse.json(payload, { status });
}
