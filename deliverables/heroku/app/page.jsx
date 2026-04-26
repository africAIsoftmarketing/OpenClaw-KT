"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import OfflineBanner from "@/components/OfflineBanner";
import SSHWarningBanner from "@/components/SSHWarningBanner";
import DiagnosticsPanel from "@/components/DiagnosticsPanel";
import ServiceControl from "@/components/ServiceControl";
import { apiGet, apiPost, clientAuth } from "@/lib/client";
import { Play, Square, Activity } from "lucide-react";

function Stat({ label, value, sub, tone }) {
  const toneCls = tone === "profit" ? "text-emerald-400" : tone === "loss" ? "text-red-400" : "text-zinc-100";
  return (
    <div className="panel p-5">
      <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">{label}</div>
      <div className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${toneCls}`}>{value}</div>
      {sub && <div className="text-xs font-mono text-zinc-500 mt-1">{sub}</div>}
    </div>
  );
}

export default function DashboardPage() {
  const [status, setStatus] = useState(null);
  const [signals, setSignals] = useState([]);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const router = useRouter();

  useEffect(() => { if (!clientAuth.get()) router.replace("/login"); }, [router]);

  const refresh = async () => {
    try {
      const [s, sigs] = await Promise.all([apiGet("/bots/status"), apiGet("/signals?limit=10")]);
      setStatus(s); setSignals(sigs); setOnline(true);
    } catch { setOnline(false); }
  };
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, []);

  const toggle = async () => {
    if (!status) return;
    setBusy(true);
    try {
      await apiPost(status.running ? "/bots/kt/stop" : "/bots/kt/start");
      await refresh();
    } catch {}
    setBusy(false);
  };

  const pnl = status?.daily_pnl_cad ?? 0;
  const pnlTone = pnl > 0 ? "profit" : pnl < 0 ? "loss" : "default";

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1">
        {!online && <OfflineBanner />}
        <SSHWarningBanner />
        <div className="p-6 max-w-[1600px] mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
              <p className="text-xs font-mono text-zinc-500 mt-1">KT Bot · Kraken · Crypto/USD</p>
            </div>
            {status && (
              <button onClick={toggle} disabled={busy}
                className={`px-4 py-2 rounded-sm text-xs font-mono uppercase tracking-wider text-white ${status.running ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"}`}>
                {status.running ? <Square className="w-3.5 h-3.5 inline mr-2" /> : <Play className="w-3.5 h-3.5 inline mr-2" />}
                {status.running ? "Stop bot" : "Start bot"}
              </button>
            )}
          </div>
          {status && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <Stat label="Bot status" value={status.running ? "RUNNING" : "STOPPED"} sub={status.running && status.started_at ? `since ${new Date(status.started_at).toLocaleTimeString()}` : "idle"} tone={status.running ? "profit" : "default"} />
              <Stat label="Daily PnL" value={`${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} CAD`} tone={pnlTone} />
              <Stat label="Open positions" value={status.open_positions ?? 0} />
              <Stat label="Active LLM" value={(status.active_llm_provider || "—").toUpperCase()} sub={status.last_llm_model || "—"} />
            </div>
          )}
          <ServiceControl onAfterAction={refresh} />
          <div className="panel">
            <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800">
              <h2 className="text-sm font-medium flex items-center gap-2"><Activity className="w-4 h-4 text-amber-400" /> Recent signals</h2>
              <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">last 10</span>
            </div>
            <div className="divide-y divide-zinc-800">
              {signals.length === 0 && <div className="px-5 py-6 text-sm text-zinc-500 font-mono">no signals yet.</div>}
              {signals.map((s) => (
                <div key={s.id} className="grid grid-cols-12 gap-2 px-5 py-2 text-xs font-mono tabular-nums items-center hover:bg-zinc-900/60">
                  <span className="col-span-3 text-zinc-500">{new Date(s.timestamp).toLocaleTimeString()}</span>
                  <span className="col-span-2">{s.symbol}</span>
                  <span className={`col-span-1 ${s.action === "BUY" ? "sig-buy" : "sig-sell"}`}>{s.action}</span>
                  <span className="col-span-1 text-zinc-300">{(s.confidence * 100).toFixed(1)}%</span>
                  <span className="col-span-2 text-zinc-500">{s.strategy}</span>
                  <span className="col-span-1"><span className={`badge ${s.status === "executed" ? "border-emerald-800 text-emerald-400" : s.status === "rejected" ? "border-red-800 text-red-400" : "border-amber-800 text-amber-400"}`}>{s.status}</span></span>
                  <span className="col-span-2 text-zinc-500 truncate">{s.llm_model}</span>
                </div>
              ))}
            </div>
          </div>

          <DiagnosticsPanel />
        </div>
      </main>
    </div>
  );
}
