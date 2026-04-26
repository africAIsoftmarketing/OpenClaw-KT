"use client";
import { useEffect, useState } from "react";
import Sidebar from "@/components/Sidebar";
import { apiGet, apiPut } from "@/lib/client";
import { RefreshCw, Zap } from "lucide-react";

const TASKS = [
  { key: "LLM_MODEL_SIGNAL", label: "Signal generation" },
  { key: "LLM_MODEL_RISK", label: "Risk assessment" },
  { key: "LLM_MODEL_SENTIMENT", label: "Sentiment analysis" },
  { key: "LLM_MODEL_SUMMARY", label: "Market summary" },
];

function Latency({ ms, label }) {
  if (ms == null) return <span className="badge border-red-900 text-red-400">{label} · offline</span>;
  const tone = ms < 300 ? "border-emerald-900 text-emerald-400" : ms < 800 ? "border-amber-900 text-amber-400" : "border-red-900 text-red-400";
  return <span className={`badge ${tone}`}>{label} · {ms}ms</span>;
}

export default function ModelsPage() {
  const [or_, setOr] = useState([]);
  const [ls, setLs] = useState([]);
  const [ping, setPing] = useState({});
  const [cfg, setCfg] = useState({});

  const refresh = async () => {
    const [orm, lsm, p, c] = await Promise.all([
      apiGet("/llm/openrouter/models").catch(() => ({ data: [] })),
      apiGet("/llm/lmstudio/models").catch(() => ({ data: [] })),
      apiGet("/llm/ping").catch(() => ({})),
      apiGet("/config/kt").catch(() => ({ values: {} })),
    ]);
    setOr(orm.data || []); setLs(lsm.data || []);
    setPing(p || {}); setCfg(c.values || {});
  };
  useEffect(() => { refresh(); }, []);

  const updateCfg = async (patch) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    try { await apiPut("/config/kt", { values: patch }); } catch {}
  };

  const provider = (cfg.LLM_PROVIDER || "openrouter").toLowerCase();
  const all = [...or_.map((m) => m.id), ...ls.map((m) => m.id)];

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 p-6 max-w-[1600px] mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">LLM Models</h1>
            <p className="text-xs font-mono text-zinc-500 mt-1">OpenRouter · LMStudio — per-task routing</p>
          </div>
          <button onClick={refresh} className="btn-ghost"><RefreshCw className="w-3.5 h-3.5 inline mr-2" /> Refresh</button>
        </div>

        <div className="panel p-5 flex items-center justify-between">
          <div>
            <div className="text-xs font-mono uppercase tracking-widest text-amber-400">Active provider</div>
            <div className="mt-2 font-mono text-lg">{provider.toUpperCase()}</div>
            <div className="mt-2 flex gap-2"><Latency ms={ping.openrouter_ms} label="OpenRouter" /><Latency ms={ping.lmstudio_ms} label="LMStudio" /></div>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs">
            <span>OpenRouter</span>
            <button onClick={() => updateCfg({ LLM_PROVIDER: provider === "openrouter" ? "lmstudio" : "openrouter" })}
              className={`relative w-11 h-6 rounded-full ${provider === "lmstudio" ? "bg-amber-500" : "bg-zinc-700"} border-none cursor-pointer`}>
              <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-all ${provider === "lmstudio" ? "left-5" : "left-0.5"}`} />
            </button>
            <span>LMStudio</span>
          </div>
        </div>

        <div className="panel p-5 space-y-4">
          <h3 className="text-xs font-mono uppercase tracking-widest text-amber-400 flex items-center gap-2">
            <Zap className="w-3.5 h-3.5" /> Model per task
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {TASKS.map((t) => (
              <div key={t.key}>
                <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">{t.label}</label>
                <select value={cfg[t.key] || ""} onChange={(e) => updateCfg({ [t.key]: e.target.value })} className="mt-1">
                  <option value="">—</option>
                  {all.map((id) => <option key={id} value={id}>{id}</option>)}
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
            <h3 className="text-sm font-medium">OpenRouter</h3>
            <Latency ms={ping.openrouter_ms} label="OpenRouter" />
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-zinc-800">
            {or_.length === 0 && <div className="px-5 py-4 text-xs text-zinc-500 font-mono">no models — set OPENROUTER_API_KEY</div>}
            {or_.map((m) => (
              <div key={m.id} className="grid grid-cols-12 gap-3 px-5 py-2 text-xs font-mono hover:bg-zinc-900/60">
                <span className="col-span-6 truncate">{m.id}</span>
                <span className="col-span-3 text-zinc-500 tabular-nums">{m.context_length ? `${(m.context_length/1000).toFixed(0)}k ctx` : "—"}</span>
                <span className="col-span-3 text-zinc-500 tabular-nums">{m.pricing?.prompt ? `$${(parseFloat(m.pricing.prompt)*1e6).toFixed(3)}/M` : "—"}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
            <h3 className="text-sm font-medium">LMStudio (local)</h3>
            <Latency ms={ping.lmstudio_ms} label="LMStudio" />
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-zinc-800">
            {ls.length === 0 && <div className="px-5 py-4 text-xs text-zinc-500 font-mono">no models — set LMSTUDIO_URL</div>}
            {ls.map((m) => <div key={m.id} className="px-5 py-2 text-xs font-mono">{m.id}</div>)}
          </div>
        </div>
      </main>
    </div>
  );
}
