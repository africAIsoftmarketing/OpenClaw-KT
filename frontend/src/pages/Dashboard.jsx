import { useEffect, useState } from "react";
import { getStatus, getSignals, startBot, stopBot } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Play, Square, Activity } from "lucide-react";
import { toast } from "sonner";

const StatCard = ({ label, value, sub, tone = "default", testid }) => {
  const toneCls =
    tone === "profit" ? "text-[#38BDF8]" : tone === "loss" ? "text-[#F43F5E]" : "text-zinc-100";
  return (
    <div className="panel p-5" data-testid={testid}>
      <div className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">{label}</div>
      <div className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${toneCls}`}>{value}</div>
      {sub && <div className="text-xs font-mono text-[#646A7A] mt-1">{sub}</div>}
    </div>
  );
};

export default function Dashboard() {
  const [status, setStatus] = useState(null);
  const [signals, setSignals] = useState([]);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    try {
      const [s, sigs] = await Promise.all([getStatus(), getSignals(10)]);
      setStatus(s);
      setSignals(sigs);
    } catch {}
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
      if (status.running) {
        await stopBot();
        toast.warning("Bot stopped");
      } else {
        await startBot();
        toast.success("Bot started");
      }
      await refresh();
    } catch {
      toast.error("Action failed");
    } finally {
      setBusy(false);
    }
  };

  if (!status) return <div className="text-sm text-[#646A7A] font-mono" data-testid="dashboard-loading">Loading…</div>;

  const pnl = status.daily_pnl_usd ?? 0;
  const pnlTone = pnl > 0 ? "profit" : pnl < 0 ? "loss" : "default";
  const pnlStr = `${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} USD`;

  return (
    <div className="space-y-6" data-testid="dashboard-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-xs font-mono text-[#646A7A] mt-1">
            KT Bot · Kraken · Crypto 24/7 · {new Date().toISOString().slice(0, 19).replace("T", " ")} UTC
          </p>
        </div>
        <Button
          onClick={toggle}
          disabled={busy}
          data-testid="toggle-bot-btn"
          className={`${
            status.running ? "bg-[#F43F5E] hover:bg-[#E11D48]" : "bg-[#38BDF8] hover:bg-[#0EA5E9]"
          } text-[#08090C] rounded-sm font-mono uppercase tracking-wider text-xs px-4`}
        >
          {status.running ? <Square className="w-3.5 h-3.5 mr-2" /> : <Play className="w-3.5 h-3.5 mr-2" />}
          {status.running ? "Stop bot" : "Start bot"}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Bot status"
          value={status.running ? "RUNNING" : "STOPPED"}
          sub={status.running && status.started_at ? `since ${new Date(status.started_at).toLocaleTimeString()}` : "idle"}
          tone={status.running ? "profit" : "default"}
          testid="stat-status"
        />
        <StatCard label="Daily PnL" value={pnlStr} tone={pnlTone} testid="stat-pnl" />
        <StatCard label="Open positions" value={status.open_positions ?? 0} testid="stat-positions" />
        <StatCard
          label="Active LLM"
          value={(status.active_llm_provider || "—").toUpperCase()}
          sub={status.last_llm_model || "—"}
          testid="stat-llm"
        />
      </div>

      <div className="panel" data-testid="recent-signals">
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#222630]">
          <h2 className="text-sm font-medium tracking-tight flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#38BDF8]" /> Recent signals
          </h2>
          <span className="text-[10px] font-mono text-[#646A7A] uppercase tracking-widest">last 10</span>
        </div>
        <div className="divide-y divide-[#222630]">
          {signals.length === 0 && (
            <div className="px-5 py-6 text-sm text-[#646A7A] font-mono">No signals yet.</div>
          )}
          {signals.map((s) => (
            <div key={s.id} className="grid grid-cols-12 gap-2 px-5 py-2 text-xs font-mono tabular-nums items-center hover:bg-[#1A1D24]">
              <span className="col-span-3 text-[#646A7A]">{new Date(s.timestamp).toLocaleTimeString()}</span>
              <span className="col-span-2 text-zinc-100">{s.symbol}</span>
              <span className={`col-span-1 ${s.action === "BUY" ? "sig-buy" : "sig-sell"}`}>{s.action}</span>
              <span className="col-span-1 text-zinc-300">{(s.confidence * 100).toFixed(1)}%</span>
              <span className="col-span-2 text-[#646A7A]">{s.strategy}</span>
              <span className="col-span-1">
                <Badge
                  variant="outline"
                  className={`rounded-sm font-mono uppercase tracking-wider text-[9px] px-1.5 py-0 ${
                    s.status === "executed" ? "border-[#38BDF8] text-[#38BDF8]" :
                    s.status === "rejected" ? "border-[#F43F5E] text-[#F43F5E]" :
                    "border-amber-700 text-amber-400"
                  }`}
                >
                  {s.status}
                </Badge>
              </span>
              <span className="col-span-2 text-[#646A7A] truncate" title={s.llm_model}>{s.llm_model}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
