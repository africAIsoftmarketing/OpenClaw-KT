import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { dropletGet, dropletPut, errorResponse } from "@/lib/droplet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SECRET_KEYS = new Set([
  "QUESTRADE_REFRESH_TOKEN",
  "OPENROUTER_API_KEY",
]);
const MASK = "***";

function maskValues(values) {
  const out = { ...values };
  for (const k of Object.keys(out)) {
    if (SECRET_KEYS.has(k) && out[k]) out[k] = MASK;
  }
  return out;
}

export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const data = await dropletGet("/config/qt");
    return NextResponse.json({
      values: maskValues(data.values || {}),
      updated_at: data.updated_at || null,
    });
  } catch (err) {
    return errorResponse(NextResponse, err);
  }
}

export async function PUT(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }
  const incoming = body.values || body;

  try {
    // Fetch current values to preserve masked secrets
    const current = await dropletGet("/config/qt");
    const curVals = current.values || {};
    const patch = {};
    for (const [k, v] of Object.entries(incoming)) {
      if (SECRET_KEYS.has(k) && v === MASK) continue; // don't overwrite with mask
      patch[k] = String(v);
    }
    const merged = { ...curVals, ...patch };
    const saved = await dropletPut("/config/qt", { values: merged });
    return NextResponse.json({
      status: "saved",
      ok: saved.ok !== false,
      values: maskValues(saved.values || merged),
    });
  } catch (err) {
    return errorResponse(NextResponse, err);
  }
}
