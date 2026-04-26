import { NextResponse } from "next/server";
import { issueToken } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req) {
  try {
    const { password } = await req.json();
    if (!password || password !== process.env.DASHBOARD_PASSWORD) {
      return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }
    const token = await issueToken();
    return NextResponse.json({ token, expires_in: 12 * 60 * 60 });
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
}
