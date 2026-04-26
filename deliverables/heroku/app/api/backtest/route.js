import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { dropletPost, errorResponse } from "@/lib/droplet";

export const runtime = "nodejs";

export async function POST(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }

  // Accept both { from, to } and { start_date, end_date } shapes
  const payload = {
    symbol: body.symbol,
    start_date: body.start_date || body.from,
    end_date: body.end_date || body.to,
    strategy: body.strategy || "smc_multitf",
    bot: body.bot || "qt",
    ...body,
  };
  if (!payload.symbol || !payload.start_date || !payload.end_date) {
    return NextResponse.json({ error: "symbol, start_date/from, end_date/to required" }, { status: 400 });
  }

  try {
    const data = await dropletPost("/backtest", payload);
    return NextResponse.json(data);
  } catch (err) {
    return errorResponse(NextResponse, err);
  }
}
