import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function ping(url) {
  const t0 = Date.now();
  try {
    const c = new AbortController();
    const id = setTimeout(() => c.abort(), 3000);
    await fetch(url, { signal: c.signal });
    clearTimeout(id);
    return Date.now() - t0;
  } catch { return null; }
}

export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauth" }, { status: 401 });
  const or_ = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
  const ls = process.env.LMSTUDIO_URL;
  const [openrouter_ms, lmstudio_ms] = await Promise.all([
    ping(or_),
    ls ? ping(`${ls.replace(/\/$/, "")}/v1/models`) : Promise.resolve(null),
  ]);
  return NextResponse.json({ openrouter_ms, lmstudio_ms });
}
