"use client";
import { useEffect, useState } from "react";
import Sidebar from "@/components/Sidebar";
import OfflineBanner from "@/components/OfflineBanner";
import { apiGet, apiPost, apiPut } from "@/lib/client";
import { Eye, EyeOff, Save, CheckCircle2, AlertTriangle } from "lucide-react";

const QT = {
  Broker: ["QUESTRADE_REFRESH_TOKEN", "ACCOUNT_ID", "ACCOUNT_TYPE", "OPENCLAW_MODE"],
  Risk: ["MAX_DAILY_LOSS_CAD", "MAX_POSITION_SIZE_CAD", "MAX_OPEN_POSITIONS", "STOP_LOSS_PERCENT", "TAKE_PROFIT_PERCENT", "MAX_ORDER_VALUE_CAD", "RISK_PER_TRADE_PERCENT"],
  Strategy: ["STRATEGY_PRIMARY", "SIGNAL_THRESHOLD", "LOOKBACK_PERIOD"],
  Market: ["MARKET_OPEN", "MARKET_CLOSE", "TIMEZONE", "CURRENCY", "EXCHANGE"],
};
const LLM = {
  Provider: ["LLM_PROVIDER"],
  OpenRouter: ["OPENROUTER_API_KEY", "OPENROUTER_BASE_URL"],
  LMStudio: ["LMSTUDIO_URL"],
  "Models per task": ["LLM_MODEL_SIGNAL", "LLM_MODEL_RISK", "LLM_MODEL_SENTIMENT", "LLM_MODEL_SUMMARY"],
};
const SECRETS = new Set(["QUESTRADE_REFRESH_TOKEN", "OPENROUTER_API_KEY", "ACCOUNT_ID"]);

function Field({ k, value, onChange }) {
  const [show, setShow] = useState(false);
  const isSecret = SECRETS.has(k);
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">{k}</label>
      <div className="relative">
        <input type={isSecret && !show ? "password" : "text"} value={value ?? ""} onChange={(e) => onChange(k, e.target.value)} />
        {isSecret && (
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 bg-transparent border-none">
            {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}

function Group({ title, keys, values, onChange }) {
  return (
    <div className="panel p-5 space-y-3">
      <h3 className="text-xs font-mono uppercase tracking-widest text-amber-400">{title}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {keys.map((k) => <Field key={k} k={k} value={values[k]} onChange={onChange} />)}
      </div>
    </div>
  );
}

export default function ConfigPage() {
  const [values, setValues] = useState({});
  const [tab, setTab] = useState("qt");
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(true);
  const [toast, setToast] = useState(null);
  const [sshConfigured, setSshConfigured] = useState(false);

  useEffect(() => {
    apiGet("/config/qt").then((r) => setValues(r.values || {})).catch(() => setOnline(false));
    apiGet("/droplet/status").then((s) => setSshConfigured(!!s.configured)).catch(() => {});
  }, []);

  const onChange = (k, v) => setValues((p) => ({ ...p, [k]: v }));
  const save = async () => {
    setSaving(true);
    setToast(null);
    try {
      await apiPut("/config/qt", { values });
      // Auto-restart via SSH if available
      if (sshConfigured) {
        try {
          const r = await apiPost("/droplet/exec", { command: "restart-qt" });
          if (r.success) {
            setToast({ type: "ok", msg: "✓ Config saved and bot restarted — new values are active" });
          } else {
            setToast({ type: "warn", msg: "✓ Config saved — restart bot manually (SSH returned an error)", detail: r.detail });
          }
        } catch (e) {
          setToast({ type: "warn", msg: "✓ Config saved — SSH restart failed", detail: e.message });
        }
      } else {
        setToast({ type: "ok", msg: "✓ Config saved — restart the bot to apply changes" });
      }
    } catch (e) {
      setToast({ type: "err", msg: "✗ Save failed", detail: e.message });
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 6000);
    }
  };

  const groups = tab === "qt" ? QT : LLM;

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1">
        {!online && <OfflineBanner />}
        <div className="p-6 max-w-[1600px] mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Configuration</h1>
              <p className="text-xs font-mono text-zinc-500 mt-1">Environment variables · persisted on Droplet</p>
            </div>
            <button onClick={save} disabled={saving} className="btn-primary">
              <Save className="w-3.5 h-3.5 inline mr-2" />{saving ? "Saving…" : "Save config"}
            </button>
          </div>

          {toast && (
            <div className={`p-3 border rounded-sm font-mono text-xs ${
              toast.type === "ok" ? "bg-emerald-950/40 border-emerald-800 text-emerald-300" :
              toast.type === "warn" ? "bg-amber-950/40 border-amber-800 text-amber-300" :
              "bg-red-950/40 border-red-800 text-red-300"
            }`}>
              <div className="font-bold flex items-center gap-2">
                {toast.type === "ok" ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                {toast.msg}
              </div>
              {toast.detail && <div className="mt-1 text-zinc-400 break-all">{toast.detail}</div>}
            </div>
          )}
          <div className="flex gap-1 border-b border-zinc-800">
            {["qt", "llm"].map((t) => (
              <button key={t} onClick={() => setTab(t)}
                className={`px-4 py-2 text-xs font-mono uppercase tracking-wider bg-transparent border-none ${tab === t ? "text-amber-400 border-b-2 border-amber-500" : "text-zinc-500"}`}>
                {t}
              </button>
            ))}
          </div>
          <div className="space-y-4">
            {Object.entries(groups).map(([title, keys]) => (
              <Group key={title} title={title} keys={keys} values={values} onChange={onChange} />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
