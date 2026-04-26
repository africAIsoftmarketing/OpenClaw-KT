import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";

async function callOpenrouter(body) {
  const key = process.env.OPENROUTER_API_KEY;
  const base = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
  if (!key) {
    const err = new Error("OPENROUTER_API_KEY not configured");
    err.status = 503;
    throw err;
  }
  const r = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "HTTP-Referer": process.env.HEROKU_APP_URL || "http://localhost:3000",
      "X-Title": "OpenClaw Dashboard",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const detail = await r.text();
    const err = new Error(`OpenRouter ${r.status}: ${detail}`);
    err.status = 502;
    throw err;
  }
  const d = await r.json();
  return { provider: "openrouter", content: d.choices[0].message.content, usage: d.usage, model: d.model };
}

async function callLmstudio(body) {
  const url = process.env.LMSTUDIO_URL;
  if (!url) {
    const err = new Error("LMSTUDIO_URL not configured");
    err.status = 503;
    throw err;
  }
  const r = await fetch(`${url.replace(/\/$/, "")}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const detail = await r.text();
    const err = new Error(`LMStudio ${r.status}: ${detail}`);
    err.status = 502;
    throw err;
  }
  const d = await r.json();
  return { provider: "lmstudio", content: d.choices[0].message.content, usage: d.usage, model: d.model };
}

export async function POST(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json();
  const provider = (body.provider || process.env.LLM_PROVIDER || "openrouter").toLowerCase();
  const primary = provider === "lmstudio" ? callLmstudio : callOpenrouter;
  const secondary = provider === "lmstudio" ? callOpenrouter : callLmstudio;

  try {
    return NextResponse.json(await primary(body));
  } catch (e1) {
    console.error(`[OpenClaw] LLM primary (${provider}) failed:`, e1.message);
    try {
      const res = await secondary(body);
      return NextResponse.json({ ...res, fallback_reason: e1.message });
    } catch (e2) {
      console.error("[OpenClaw] LLM fallback also failed:", e2.message);
      return NextResponse.json(
        { error: "Both LLM providers failed", primary: e1.message, fallback: e2.message },
        { status: e1.status || 502 }
      );
    }
  }
}
