import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = process.env.LMSTUDIO_URL;
  if (!url) {
    return NextResponse.json({ error: "LMSTUDIO_URL not configured" }, { status: 503 });
  }
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/v1/models`, { cache: "no-store" });
    if (!r.ok) {
      const detail = await r.text();
      return NextResponse.json({ error: `LMStudio ${r.status}`, detail }, { status: 502 });
    }
    const data = await r.json();
    return NextResponse.json({ data: data.data || [] });
  } catch (err) {
    console.error("[OpenClaw] LMStudio models failed:", err.message);
    return NextResponse.json({ error: "LMStudio unreachable", detail: err.message }, { status: 502 });
  }
}
