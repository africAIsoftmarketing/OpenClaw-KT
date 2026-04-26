import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Returns whether SSH remote control is configured on the server.
// Never leaks the password — only whether it's set.
export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const host = process.env.DROPLET_HOST || (process.env.DROPLET_URL || "").replace(/^https?:\/\//, "").replace(/:\d+.*$/, "");
  const hasPassword = !!process.env.DROPLET_SSH_PASSWORD;
  const username = process.env.DROPLET_USER || "root";
  return NextResponse.json({
    configured: !!(host && hasPassword),
    host: host || null,
    username,
    has_password: hasPassword,
  });
}
