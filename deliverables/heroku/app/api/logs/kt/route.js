import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { dropletGet, errorResponse } from "@/lib/droplet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const limit = parseInt(url.searchParams.get("limit") || "200", 10);
  try {
    const data = await dropletGet(`/logs/kt?limit=${limit}`);
    return NextResponse.json(Array.isArray(data) ? data : []);
  } catch (err) {
    return errorResponse(NextResponse, err);
  }
}
