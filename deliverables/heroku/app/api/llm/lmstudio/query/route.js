import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const url = process.env.LMSTUDIO_URL;
  if (!url) {
    return NextResponse.json({ error: "LMSTUDIO_URL not configured" }, { status: 503 });
  }
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: body.model, messages: body.messages,
        temperature: body.temperature ?? 0.7, max_tokens: body.max_tokens ?? 256,
      }),
    });
    if (!r.ok) {
      const detail = await r.text();
      return NextResponse.json({ error: `LMStudio ${r.status}`, detail }, { status: 502 });
    }
    const d = await r.json();
    return NextResponse.json({
      provider: "lmstudio",
      content: d.choices?.[0]?.message?.content || "",
      usage: d.usage, model: d.model,
    });
  } catch (err) {
    console.error("[OpenClaw] LMStudio query failed:", err.message);
    return NextResponse.json({ error: "LMStudio unreachable", detail: err.message }, { status: 502 });
  }
}
