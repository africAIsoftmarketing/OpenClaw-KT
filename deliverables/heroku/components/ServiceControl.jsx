"use client";
import { useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/client";
import { Play, Square, RotateCw, Loader2, Terminal, AlertTriangle, CheckCircle2 } from "lucide-react";

const BUTTONS = [
  { key: "start-qt",    label: "Start bot",    icon: Play,    tone: "emerald" },
  { key: "stop-qt",     label: "Stop bot",     icon: Square,  tone: "red" },
  { key: "restart-qt",  label: "Restart bot",  icon: RotateCw, tone: "amber" },
  { key: "restart-api", label: "Restart API",  icon: RotateCw, tone: "zinc" },
];

const TONE_CLS = {
  emerald: "bg-emerald-600 hover:bg-emerald-700 text-white",
  red: "bg-red-600 hover:bg-red-700 text-white",
  amber: "bg-amber-500 hover:bg-amber-600 text-zinc-950",
  zinc: "bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700",
};

export default function ServiceControl({ onAfterAction }) {
  const [sshStatus, setSshStatus] = useState(null);
  const [pending, setPending] = useState(null);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    apiGet("/droplet/status").then(setSshStatus).catch(() => setSshStatus({ configured: false }));
  }, []);

  const pushToast = (t) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, ...t }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 5000);
  };

  const exec = async (key) => {
    setPending(key);
    try {
      const res = await apiPost("/droplet/exec", { command: key });
      if (res.success) {
        pushToast({ type: "ok", msg: `✓ ${res.shell} · exit ${res.code}`, detail: (res.stdout || res.stderr || "").slice(0, 200) });
      } else {
        pushToast({ type: "err", msg: `✗ ${res.error || "failed"}`, detail: res.detail });
      }
    } catch (e) {
      // Try to extract structured error
      let detail = e.message;
      try {
        const r = await fetch(`/api/droplet/exec`, {
          method: "POST",
          headers: { Authorization: `Bearer ${localStorage.getItem("oc_token")}`, "Content-Type": "application/json" },
          body: JSON.stringify({ command: key }),
        });
        const b = await r.json();
        detail = b.detail || b.error || detail;
      } catch {}
      pushToast({ type: "err", msg: "✗ SSH failed", detail });
    } finally {
      setPending(null);
      if (onAfterAction) onAfterAction(key);
    }
  };

  if (!sshStatus) {
    return (
      <div className="panel p-5 text-xs font-mono text-zinc-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> loading SSH status…
      </div>
    );
  }

  return (
    <div className="panel" data-testid="service-control">
      <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800">
        <h2 className="text-sm font-medium tracking-tight flex items-center gap-2">
          <Terminal className="w-4 h-4 text-amber-400" /> Service control
          {sshStatus.configured ? (
            <span className="badge border-emerald-800 text-emerald-400 ml-2">SSH ready</span>
          ) : (
            <span className="badge border-amber-800 text-amber-400 ml-2">SSH not configured</span>
          )}
        </h2>
        {sshStatus.configured && (
          <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
            {sshStatus.username}@{sshStatus.host}
          </span>
        )}
      </div>

      {!sshStatus.configured && (
        <div className="mx-5 mt-4 text-xs font-mono text-amber-400/90 p-3 bg-amber-950/30 border border-amber-900/50 rounded-sm flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Remote control disabled</div>
            <div className="text-zinc-300 mt-1">Add these to Heroku Config Vars to enable start/stop/restart from this dashboard:</div>
            <code className="block mt-2 text-amber-400 text-[11px]">
              heroku config:set DROPLET_HOST=146.190.243.13 DROPLET_USER=root DROPLET_SSH_PASSWORD=&lt;your_root_password&gt;
            </code>
          </div>
        </div>
      )}

      <div className="p-5 grid grid-cols-2 md:grid-cols-4 gap-3">
        {BUTTONS.map((b) => (
          <button
            key={b.key}
            data-testid={`svc-${b.key}`}
            onClick={() => exec(b.key)}
            disabled={!sshStatus.configured || pending !== null}
            className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-sm text-xs font-mono uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed ${TONE_CLS[b.tone]}`}
          >
            {pending === b.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <b.icon className="w-3.5 h-3.5" />}
            {b.label}
          </button>
        ))}
      </div>

      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-md">
          {toasts.map((t) => (
            <div key={t.id}
              className={`p-3 border rounded-sm font-mono text-xs shadow-2xl ${
                t.type === "ok" ? "bg-emerald-950/95 border-emerald-800 text-emerald-200" : "bg-red-950/95 border-red-800 text-red-200"
              }`}>
              <div className="font-bold flex items-center gap-2">
                {t.type === "ok" ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                {t.msg}
              </div>
              {t.detail && <div className="mt-1 text-zinc-300 break-all max-h-20 overflow-y-auto">{t.detail}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
