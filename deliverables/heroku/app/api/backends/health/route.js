import { NextResponse } from "next/server";
import { dropletGet, errorResponse } from "@/lib/droplet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const t0 = Date.now();
  try {
    const data = await dropletGet("/health");
    return NextResponse.json({
      status: "ok",
      droplet: { status: data.status || "ok", ...data },
      latency_ms: Date.now() - t0,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json({
      status: "error",
      droplet: { status: "error" },
      error: "Backend unavailable",
      detail: err.message || String(err),
      latency_ms: Date.now() - t0,
      timestamp: new Date().toISOString(),
    }, { status: 502 });
  }
}
