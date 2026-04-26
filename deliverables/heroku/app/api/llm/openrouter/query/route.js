import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const key = process.env.OPENROUTER_API_KEY;
  const base = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";

  if (!key) {
    return NextResponse.json({ error: "OPENROUTER_API_KEY not configured" }, { status: 503 });
  }

  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "HTTP-Referer": process.env.HEROKU_APP_URL || "http://localhost:3000",
        "X-Title": "OpenClaw Dashboard",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: body.model,
        messages: body.messages,
        temperature: body.temperature ?? 0.7,
        max_tokens: body.max_tokens ?? 256,
      }),
    });
    if (!r.ok) {
      const detail = await r.text();
      return NextResponse.json({ error: `OpenRouter ${r.status}`, detail }, { status: 502 });
    }
    const d = await r.json();
    return NextResponse.json({
      provider: "openrouter",
      content: d.choices?.[0]?.message?.content || "",
      usage: d.usage,
      model: d.model,
    });
  } catch (err) {
    console.error("[OpenClaw] OpenRouter query failed:", err.message);
    return NextResponse.json({ error: "OpenRouter unreachable", detail: err.message }, { status: 502 });
  }
}
