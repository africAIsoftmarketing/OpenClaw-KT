"use client";
import { useEffect, useRef, useState } from "react";
import Sidebar from "@/components/Sidebar";
import { apiGet, apiPost } from "@/lib/client";
import { Pause, Play, Trash2, Download, Radio, AlertTriangle, RotateCw, Square, Loader2 } from "lucide-react";

export default function LogsPage() {
  const [logs, setLogs] = useState([]);
  const [paused, setPaused] = useState(false);
  const [err, setErr] = useState(null);
  const [lastOk, setLastOk] = useState(null);
  const [sshConfigured, setSshConfigured] = useState(false);
  const [sshBusy, setSshBusy] = useState(null);
  const [sshToast, setSshToast] = useState(null);
  const panelRef = useRef(null);

  useEffect(() => { apiGet("/droplet/status").then((s) => setSshConfigured(!!s.configured)).catch(() => {}); }, []);

  const sshRun = async (command) => {
    setSshBusy(command);
    try {
      const res = await apiPost("/droplet/exec", { command });
      setSshToast({ type: res.success ? "ok" : "err",
        msg: res.success ? `✓ ${res.shell}` : `✗ ${res.error || "failed"}`,
        detail: res.stdout || res.stderr || res.detail || "" });
    } catch (e) {
      setSshToast({ type: "err", msg: "✗ SSH failed", detail: e.message });
    } finally {
      setSshBusy(null);
      setTimeout(() => setSshToast(null), 5000);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (paused) return;
      try {
        const data = await apiGet("/logs/kt?limit=200");
        if (!cancelled) { setLogs(data); setErr(null); setLastOk(new Date()); }
      } catch (e) {
        // Extract actual backend error from 502 response
        try {
          const resp = await fetch(`/api/logs/kt?limit=1`, { headers: { Authorization: `Bearer ${localStorage.getItem("oc_token")}` } });
          const body = await resp.json();
          if (!cancelled) setErr({ status: resp.status, ...body });
        } catch {
          if (!cancelled) setErr({ status: "network", detail: e.message });
        }
      }
    };
    tick();
    const id = setInterval(tick, 2500);
    return () => { cancelled = true; clearInterval(id); };
  }, [paused]);

  useEffect(() => {
    if (!paused && panelRef.current) panelRef.current.scrollTop = panelRef.current.scrollHeight;
  }, [logs, paused]);

  const download = () => {
    const content = logs.map((l) => `${l.ts} [${l.level}] ${l.message}`).join("\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url; a.download = `openclaw-logs-${new Date().toISOString().slice(0,19)}.log`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 p-6 max-w-[1600px] mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Live logs</h1>
            <p className="text-xs font-mono text-zinc-500 mt-1 flex items-center gap-2">
              <Radio className={`w-3 h-3 ${err ? "text-red-400" : "text-emerald-400"}`} />
              {err ? "FAILING" : "polling"} · {logs.length} lines
              {lastOk && <span className="ml-2 text-zinc-600">· last ok {lastOk.toLocaleTimeString()}</span>}
            </p>
          </div>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={() => sshRun("restart-kt")} disabled={!sshConfigured || sshBusy !== null} data-testid="logs-ssh-restart">
              {sshBusy === "restart-kt" ? <Loader2 className="w-3.5 h-3.5 inline mr-2 animate-spin" /> : <RotateCw className="w-3.5 h-3.5 inline mr-2" />}
              Restart bot
            </button>
            <button className="btn-ghost" onClick={() => sshRun("stop-kt")} disabled={!sshConfigured || sshBusy !== null} data-testid="logs-ssh-stop">
              {sshBusy === "stop-kt" ? <Loader2 className="w-3.5 h-3.5 inline mr-2 animate-spin" /> : <Square className="w-3.5 h-3.5 inline mr-2" />}
              Stop bot
            </button>
            <button className="btn-ghost" onClick={() => setPaused((p) => !p)}>
              {paused ? <Play className="w-3.5 h-3.5 inline mr-2" /> : <Pause className="w-3.5 h-3.5 inline mr-2" />}
              {paused ? "Resume" : "Pause"}
            </button>
            <button className="btn-ghost" onClick={() => setLogs([])}>
              <Trash2 className="w-3.5 h-3.5 inline mr-2" /> Clear
            </button>
            <button className="btn-primary" onClick={download}>
              <Download className="w-3.5 h-3.5 inline mr-2" /> Download
            </button>
          </div>
        </div>

        {sshToast && (
          <div className={`p-3 border rounded-sm font-mono text-xs ${sshToast.type === "ok" ? "bg-emerald-950/40 border-emerald-800 text-emerald-300" : "bg-red-950/40 border-red-800 text-red-300"}`}>
            <div className="font-bold">{sshToast.msg}</div>
            {sshToast.detail && <div className="mt-1 text-zinc-400 break-all max-h-24 overflow-y-auto">{sshToast.detail}</div>}
          </div>
        )}

        {err && (
          <div className="p-4 bg-red-950/40 border border-red-900 rounded-sm font-mono text-xs space-y-1">
            <div className="flex items-center gap-2 text-red-400 font-bold">
              <AlertTriangle className="w-4 h-4" /> Backend error — status {err.status}
            </div>
            <div className="text-red-300">{err.error || "Unknown"}</div>
            <div className="text-zinc-400 break-all">{err.detail}</div>
            {err.detail?.includes("404") && (
              <div className="mt-2 p-2 bg-zinc-900 border border-zinc-800 text-zinc-300">
                👉 Your Droplet is running the old <code>main.py</code>. Deploy the new one:<br/>
                <code className="text-amber-400 text-[11px] block mt-1">
                  scp deliverables/droplet/main.py root@146.190.243.13:/root/openclaw-api/main.py
                </code>
                <code className="text-amber-400 text-[11px] block">
                  ssh root@146.190.243.13 systemctl restart openclaw-api
                </code>
              </div>
            )}
            {err.detail?.includes("401") && (
              <div className="mt-2 p-2 bg-zinc-900 border border-zinc-800 text-zinc-300">
                👉 Heroku <code>DROPLET_SECRET</code> doesn't match Droplet's systemd env.<br/>
                <code className="text-amber-400 text-[11px]">heroku config:get DROPLET_SECRET --app openclaw-dashboard-kt</code>
              </div>
            )}
          </div>
        )}

        <div ref={panelRef} className="bg-black border border-zinc-800 rounded-sm p-4 font-mono text-xs overflow-y-auto"
             style={{ minHeight: 600, maxHeight: "72vh" }}>
          {logs.length === 0 && !err && <div className="text-zinc-600">waiting for logs… (start the bot to generate lines)</div>}
          {logs.length === 0 && err && <div className="text-zinc-600">— no logs (endpoint error above) —</div>}
          {logs.map((l, i) => (
            <div key={i} className="flex gap-3 leading-5">
              <span className="text-zinc-600 shrink-0">{(l.ts || "").slice(11, 19)}</span>
              <span className={`shrink-0 w-14 level-${l.level}`}>[{l.level}]</span>
              <span className={`level-${l.level}`}>{l.message}</span>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
