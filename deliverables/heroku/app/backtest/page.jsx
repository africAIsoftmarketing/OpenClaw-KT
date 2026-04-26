"use client";
import { useState } from "react";
import Sidebar from "@/components/Sidebar";
import { apiPost } from "@/lib/client";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Play } from "lucide-react";

const STRATS = ["smc_multitf", "rsi_divergence", "breakout_vol", "mean_reversion"];
const today = new Date();
const fmt = (d) => d.toISOString().slice(0, 10);

function Metric({ label, value, sub, tone }) {
  const toneCls = tone === "profit" ? "text-emerald-400" : tone === "loss" ? "text-red-400" : "text-zinc-100";
  return (
    <div className="panel p-4">
      <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">{label}</div>
      <div className={`mt-1 font-mono tabular-nums text-xl ${toneCls}`}>{value}</div>
      {sub && <div className="text-[10px] font-mono text-zinc-500 mt-0.5">{sub}</div>}
    </div>
  );
}

export default function BacktestPage() {
  const [form, setForm] = useState({
    symbol: "SHOP.TO", start_date: fmt(new Date(today.getTime() - 90 * 864e5)),
    end_date: fmt(today), strategy: "smc_multitf",
    max_position_size_cad: 5000, stop_loss_percent: 3.0, take_profit_percent: 6.0,
  });
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);

  const onSubmit = async (e) => {
    e.preventDefault();
    setRunning(true);
    try { setResult(await apiPost("/backtest", form)); } catch {}
    setRunning(false);
  };
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 p-6 max-w-[1600px] mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Backtest</h1>
          <p className="text-xs font-mono text-zinc-500 mt-1">Run a simulated strategy over historical bars</p>
        </div>

        <form onSubmit={onSubmit} className="panel p-5 grid grid-cols-1 md:grid-cols-6 gap-4">
          <div className="md:col-span-2">
            <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Symbol</label>
            <input value={form.symbol} onChange={(e) => set("symbol", e.target.value.toUpperCase())} />
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Start</label>
            <input type="date" value={form.start_date} onChange={(e) => set("start_date", e.target.value)} />
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">End</label>
            <input type="date" value={form.end_date} onChange={(e) => set("end_date", e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Strategy</label>
            <select value={form.strategy} onChange={(e) => set("strategy", e.target.value)}>
              {STRATS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Max pos CAD</label>
            <input type="number" value={form.max_position_size_cad} onChange={(e) => set("max_position_size_cad", +e.target.value)} />
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Stop-loss %</label>
            <input type="number" step="0.1" value={form.stop_loss_percent} onChange={(e) => set("stop_loss_percent", +e.target.value)} />
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Take-profit %</label>
            <input type="number" step="0.1" value={form.take_profit_percent} onChange={(e) => set("take_profit_percent", +e.target.value)} />
          </div>
          <div className="md:col-span-3 flex items-end">
            <button type="submit" disabled={running} className="btn-primary w-full">
              <Play className="w-3.5 h-3.5 inline mr-2" /> {running ? "Running…" : "Run backtest"}
            </button>
          </div>
        </form>

        {result && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <Metric label="Return" value={`${result.metrics.return_pct >= 0 ? "+" : ""}${result.metrics.return_pct}%`} tone={result.metrics.return_pct >= 0 ? "profit" : "loss"} />
              <Metric label="Sharpe" value={result.metrics.sharpe} />
              <Metric label="Max DD" value={`${result.metrics.max_drawdown_pct}%`} tone="loss" />
              <Metric label="Win rate" value={`${(result.metrics.win_rate * 100).toFixed(1)}%`} />
              <Metric label="Trades" value={result.metrics.total_trades} sub={`avg hold ${result.metrics.avg_holding_time_bars} bars`} />
            </div>
            <div className="panel p-5">
              <div className="text-xs font-mono uppercase tracking-widest text-amber-400 mb-3">Equity curve</div>
              <div style={{ width: "100%", height: 360, minHeight: 360 }}>
                <ResponsiveContainer width="100%" height="100%" minHeight={360}>
                  <LineChart data={result.equity_curve}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                    <XAxis dataKey="bar" stroke="#71717a" fontSize={10} />
                    <YAxis stroke="#71717a" fontSize={10} domain={["auto", "auto"]} />
                    <Tooltip contentStyle={{ background: "#18181b", border: "1px solid #27272a", fontSize: 11 }} />
                    <Line type="monotone" dataKey="equity" stroke="#f59e0b" strokeWidth={1.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
