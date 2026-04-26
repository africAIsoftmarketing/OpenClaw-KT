"use client";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/client";
import { CheckCircle2, XCircle, RefreshCw, AlertTriangle } from "lucide-react";

const PATH_LABELS = {
  "/health": "Health",
  "/bots/status": "Bot status",
  "/config/kt": "Config",
  "/signals": "Signals",
  "/logs/kt?limit=1": "Logs",
};

export default function DiagnosticsPanel() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);

  const run = async () => {
    setLoading(true); setErr(null);
    try { setData(await apiGet("/diagnostics")); }
    catch (e) { setErr(e?.message || "failed"); setData(null); }
    finally { setLoading(false); }
  };

  useEffect(() => { run(); }, []);

  return (
    <div className="panel">
      <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800">
        <h2 className="text-sm font-medium tracking-tight flex items-center gap-2">
          {data?.all_ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          ) : data ? (
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          ) : (
            <XCircle className="w-4 h-4 text-zinc-500" />
          )}
          Droplet diagnostics
        </h2>
        <button onClick={run} disabled={loading}
          className="text-xs font-mono uppercase tracking-widest text-zinc-400 hover:text-amber-400 bg-transparent border-none flex items-center gap-1">
          <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} /> {loading ? "checking…" : "refresh"}
        </button>
      </div>

      {err && (
        <div className="mx-5 mt-3 text-xs font-mono text-red-400 p-3 bg-red-950/40 border border-red-900 rounded-sm">
          /api/diagnostics failed: {err}
        </div>
      )}

      {data && !data.configured && (
        <div className="mx-5 mt-3 text-xs font-mono text-red-400 p-3 bg-red-950/40 border border-red-900 rounded-sm">
          <strong>Heroku config missing.</strong> Set <code>DROPLET_URL</code> and <code>DROPLET_SECRET</code> via
          <code className="ml-1">heroku config:set ...</code>
        </div>
      )}

      {data?.configured && (
        <>
          <div className="px-5 py-2 text-[10px] font-mono text-zinc-500 grid grid-cols-2 gap-1 border-b border-zinc-800">
            <span>URL : <span className="text-zinc-300">{data.droplet_url}</span></span>
            <span>Secret : <span className="text-zinc-300">{data.secret_prefix}</span> ({data.secret_length} chars)</span>
          </div>
          <div className="divide-y divide-zinc-800">
            {data.probes.map((p) => {
              const label = PATH_LABELS[p.path] || p.path;
              return (
                <div key={p.path} className="grid grid-cols-12 gap-3 px-5 py-2 text-xs font-mono items-center hover:bg-zinc-900/60">
                  <span className="col-span-1">
                    {p.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-red-400" />}
                  </span>
                  <span className="col-span-3 text-zinc-200">{label}</span>
                  <span className="col-span-2 text-zinc-500">{p.method} {p.path}</span>
                  <span className="col-span-2 tabular-nums text-zinc-300">
                    {p.status ? `HTTP ${p.status}` : "—"}
                  </span>
                  <span className="col-span-1 tabular-nums text-zinc-500">{p.latency_ms}ms</span>
                  <span className={`col-span-3 truncate ${p.ok ? "text-zinc-500" : "text-red-400"}`} title={p.error || p.preview}>
                    {p.error || (p.ok ? p.preview?.slice(0, 40) + "…" : p.preview?.slice(0, 40))}
                  </span>
                </div>
              );
            })}
          </div>
          {!data.all_ok && (
            <div className="mx-5 my-3 text-[11px] font-mono text-amber-400/80 p-3 bg-amber-950/30 border border-amber-900/50 rounded-sm leading-relaxed">
              <div className="font-bold mb-1">Hints :</div>
              <ul className="list-disc pl-4 space-y-0.5">
                <li><code>/logs/kt → 404</code> : your Droplet runs the old main.py. SCP the new one:<br/>
                  <code className="text-zinc-300 block mt-0.5">scp deliverables/droplet/main.py root@DROPLET_IP:/root/openclaw-api/main.py && ssh root@DROPLET_IP systemctl restart openclaw-api</code>
                </li>
                <li><code>/bots/status → 401</code> : Heroku <code>DROPLET_SECRET</code> doesn't match Droplet's systemd env.</li>
                <li><code>connect ETIMEDOUT</code> : Droplet firewall (ufw) or API service down.</li>
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
