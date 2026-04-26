import { useEffect, useState } from "react";
import { getOpenrouterModels, getLmstudioModels, getLlmPing, getConfig, putConfig } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { RefreshCw, Zap } from "lucide-react";
import { toast } from "sonner";

const TASKS = [
  { key: "LLM_MODEL_SIGNAL", label: "Signal generation" },
  { key: "LLM_MODEL_RISK", label: "Risk assessment" },
  { key: "LLM_MODEL_SENTIMENT", label: "Sentiment analysis" },
  { key: "LLM_MODEL_SUMMARY", label: "Market summary" },
];

function LatencyBadge({ ms, label }) {
  if (ms == null) return <Badge variant="outline" className="border-red-900 text-red-400 rounded-sm font-mono text-[10px] uppercase tracking-wider">{label} · offline</Badge>;
  const tone = ms < 300 ? "text-emerald-400 border-emerald-900" : ms < 800 ? "text-amber-400 border-amber-900" : "text-red-400 border-red-900";
  return (
    <Badge variant="outline" className={`rounded-sm font-mono text-[10px] uppercase tracking-wider ${tone}`} data-testid={`latency-${label.toLowerCase()}`}>
      {label} · {ms}ms
    </Badge>
  );
}

export default function Models() {
  const [orModels, setOrModels] = useState([]);
  const [lsModels, setLsModels] = useState([]);
  const [ping, setPing] = useState({ openrouter_ms: null, lmstudio_ms: null });
  const [cfg, setCfg] = useState({});
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const [or, ls, p, c] = await Promise.all([
        getOpenrouterModels().catch(() => ({ data: [] })),
        getLmstudioModels().catch(() => ({ data: [] })),
        getLlmPing().catch(() => ({})),
        getConfig(),
      ]);
      setOrModels(or.data || []);
      setLsModels(ls.data || []);
      setPing(p || {});
      setCfg(c.values || {});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refresh(); }, []);

  const updateCfg = async (patch) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    try {
      await putConfig(patch);
      toast.success("Saved");
    } catch {
      toast.error("Save failed");
    }
  };

  const provider = (cfg.LLM_PROVIDER || "openrouter").toLowerCase();

  if (loading) return <div className="text-sm text-zinc-500 font-mono">Loading models…</div>;

  const allOptions = [
    ...orModels.map((m) => ({ id: m.id, label: m.id, ctx: m.context_length })),
    ...lsModels.map((m) => ({ id: m.id, label: m.id, ctx: null })),
  ];

  return (
    <div className="space-y-6" data-testid="models-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">LLM Models</h1>
          <p className="text-xs font-mono text-zinc-500 mt-1">OpenRouter · LMStudio — per-task routing</p>
        </div>
        <Button onClick={refresh} variant="outline" data-testid="refresh-models-btn"
          className="bg-zinc-900 border-zinc-800 hover:bg-zinc-800 rounded-sm text-xs font-mono uppercase tracking-wider">
          <RefreshCw className="w-3.5 h-3.5 mr-2" /> Refresh
        </Button>
      </div>

      {/* Provider toggle */}
      <div className="panel p-5 flex items-center justify-between" data-testid="provider-toggle">
        <div>
          <div className="text-xs font-mono uppercase tracking-widest text-amber-400">Active provider</div>
          <div className="mt-2 font-mono text-lg">{provider.toUpperCase()}</div>
          <div className="mt-2 flex gap-2">
            <LatencyBadge ms={ping.openrouter_ms} label="OpenRouter" />
            <LatencyBadge ms={ping.lmstudio_ms} label="LMStudio" />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-zinc-400">OpenRouter</span>
          <Switch
            checked={provider === "lmstudio"}
            onCheckedChange={(v) => updateCfg({ LLM_PROVIDER: v ? "lmstudio" : "openrouter" })}
            data-testid="provider-switch"
          />
          <span className="text-xs font-mono text-zinc-400">LMStudio</span>
        </div>
      </div>

      {/* Per-task selectors */}
      <div className="panel p-5 space-y-4" data-testid="tasks-panel">
        <h3 className="text-xs font-mono uppercase tracking-widest text-amber-400 flex items-center gap-2">
          <Zap className="w-3.5 h-3.5" /> Model per task
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {TASKS.map((t) => (
            <div key={t.key} data-testid={`task-${t.key}`}>
              <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">{t.label}</label>
              <Select
                value={cfg[t.key] || ""}
                onValueChange={(v) => updateCfg({ [t.key]: v })}
              >
                <SelectTrigger data-testid={`select-${t.key}`} className="bg-black border-zinc-800 font-mono text-xs rounded-sm h-9 mt-1">
                  <SelectValue placeholder="select model" />
                </SelectTrigger>
                <SelectContent className="bg-zinc-900 border-zinc-800 font-mono text-xs">
                  {allOptions.map((m) => (
                    <SelectItem key={m.id} value={m.id} className="font-mono">
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      </div>

      {/* OpenRouter */}
      <div className="panel" data-testid="openrouter-panel">
        <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-medium tracking-tight">OpenRouter</h3>
          <LatencyBadge ms={ping.openrouter_ms} label="OpenRouter" />
        </div>
        <div className="max-h-96 overflow-y-auto divide-y divide-zinc-800">
          {orModels.length === 0 && <div className="px-5 py-4 text-xs text-zinc-500 font-mono">no models — set OPENROUTER_API_KEY in Config</div>}
          {orModels.map((m) => (
            <div key={m.id} className="grid grid-cols-12 gap-3 px-5 py-2 text-xs font-mono hover:bg-zinc-900/60">
              <span className="col-span-6 text-zinc-100 truncate">{m.id}</span>
              <span className="col-span-3 text-zinc-500 tabular-nums">{m.context_length ? `${(m.context_length/1000).toFixed(0)}k ctx` : "—"}</span>
              <span className="col-span-3 text-zinc-500 tabular-nums">
                {m.pricing?.prompt ? `$${(parseFloat(m.pricing.prompt) * 1e6).toFixed(3)}/M in` : "—"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* LMStudio */}
      <div className="panel" data-testid="lmstudio-panel">
        <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-medium tracking-tight">LMStudio (local)</h3>
          <LatencyBadge ms={ping.lmstudio_ms} label="LMStudio" />
        </div>
        <div className="max-h-96 overflow-y-auto divide-y divide-zinc-800">
          {lsModels.length === 0 && <div className="px-5 py-4 text-xs text-zinc-500 font-mono">no models — set LMSTUDIO_URL in Config</div>}
          {lsModels.map((m) => (
            <div key={m.id} className="px-5 py-2 text-xs font-mono hover:bg-zinc-900/60 text-zinc-100">
              {m.id}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
