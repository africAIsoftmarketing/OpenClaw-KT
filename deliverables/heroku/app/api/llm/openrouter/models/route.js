import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const key = process.env.OPENROUTER_API_KEY;
  const base = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";

  if (!key) {
    return NextResponse.json({ error: "OPENROUTER_API_KEY not configured" }, { status: 503 });
  }

  try {
    const r = await fetch(`${base}/models`, {
      headers: {
        Authorization: `Bearer ${key}`,
        "HTTP-Referer": process.env.HEROKU_APP_URL || "http://localhost:3000",
        "X-Title": "OpenClaw Dashboard",
      },
      cache: "no-store",
    });
    if (!r.ok) {
      const detail = await r.text();
      return NextResponse.json({ error: `OpenRouter ${r.status}`, detail }, { status: 502 });
    }
    const data = await r.json();
    const slim = (data.data || []).map((m) => ({
      id: m.id, name: m.name || m.id,
      context_length: m.context_length, pricing: m.pricing,
    }));
    return NextResponse.json({ data: slim });
  } catch (err) {
    console.error("[OpenClaw] OpenRouter models failed:", err.message);
    return NextResponse.json({ error: "OpenRouter unreachable", detail: err.message }, { status: 502 });
  }
}
