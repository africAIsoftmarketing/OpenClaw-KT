import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DROPLET_URL = () => process.env.DROPLET_URL || "";
const DROPLET_SECRET = () => process.env.DROPLET_SECRET || "";

async function probe(method, path, body) {
  const t0 = Date.now();
  const url = `${DROPLET_URL()}${path}`;
  try {
    const r = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-OpenClaw-Secret": DROPLET_SECRET(),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const latency = Date.now() - t0;
    let preview;
    try { preview = await r.text(); } catch { preview = ""; }
    return {
      path, method, status: r.status, ok: r.ok,
      latency_ms: latency,
      preview: preview.slice(0, 200),
    };
  } catch (err) {
    return {
      path, method, status: 0, ok: false,
      latency_ms: Date.now() - t0,
      error: err.message || String(err),
    };
  }
}

export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!DROPLET_URL()) {
    return NextResponse.json({
      configured: false,
      error: "DROPLET_URL not set on Heroku",
    }, { status: 503 });
  }

  const probes = await Promise.all([
    probe("GET", "/health"),
    probe("GET", "/bots/status"),
    probe("GET", "/config/kt"),
    probe("GET", "/signals"),
    probe("GET", "/logs/kt?limit=1"),
  ]);

  // Individual service checks (via systemctl through API)
  const summary = {
    configured: true,
    droplet_url: DROPLET_URL(),
    secret_length: DROPLET_SECRET().length,
    secret_prefix: DROPLET_SECRET().slice(0, 6) + "…",
    probes,
    all_ok: probes.every((p) => p.ok),
    timestamp: new Date().toISOString(),
  };
  return NextResponse.json(summary);
}
