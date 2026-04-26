import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { dropletPost, errorResponse } from "@/lib/droplet";

export const runtime = "nodejs";

export async function POST(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const data = await dropletPost("/bots/kt/start");
    return NextResponse.json({ status: "started", ok: data.ok !== false, ...data });
  } catch (err) {
    return errorResponse(NextResponse, err);
  }
}
