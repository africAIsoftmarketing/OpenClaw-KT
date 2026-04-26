import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { dropletGet, errorResponse } from "@/lib/droplet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const data = await dropletGet("/bots/status");
    return NextResponse.json({
      qt: data.running ? "active" : "inactive",
      running: !!data.running,
      started_at: data.started_at || null,
      daily_pnl_cad: data.daily_pnl_cad ?? null,
      open_positions: data.open_positions ?? null,
      last_signal_at: data.last_signal_at || null,
      last_llm_model: data.last_llm_model || null,
      active_llm_provider: process.env.LLM_PROVIDER || "openrouter",
    });
  } catch (err) {
    return errorResponse(NextResponse, err);
  }
}
