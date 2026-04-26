import { useState } from "react";
import { runBacktest } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { toast } from "sonner";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Play } from "lucide-react";

const STRATS = ["sma_cross", "rsi_oversold", "momentum", "breakout_vol", "mean_reversion"];
const today = new Date();
const fmt = (d) => d.toISOString().slice(0, 10);

function Metric({ label, value, sub, tone }) {
  const toneCls = tone === "profit" ? "text-[#38BDF8]" : tone === "loss" ? "text-[#F43F5E]" : "text-zinc-100";
  return (
    <div className="panel p-4">
      <div className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">{label}</div>
      <div className={`mt-1 font-mono tabular-nums text-xl ${toneCls}`}>{value}</div>
      {sub && <div className="text-[10px] font-mono text-[#646A7A] mt-0.5">{sub}</div>}
    </div>
  );
}

export default function Backtest() {
  const [form, setForm] = useState({
    symbol: "XBTUSD",
    start_date: fmt(new Date(today.getTime() - 30 * 864e5)),
    end_date: fmt(today),
    strategy: "sma_cross",
    max_position_size_usd: 5000,
    stop_loss_percent: 3.0,
    take_profit_percent: 6.0,
  });
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);

  const onSubmit = async (e) => {
    e.preventDefault();
    setRunning(true);
    try {
      const r = await runBacktest(form);
      setResult(r);
      toast.success(`Backtest complete (${r.data_source || "live"})`);
    } catch {
      toast.error("Backtest failed");
    } finally {
      setRunning(false);
    }
  };

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="space-y-6" data-testid="backtest-page">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Backtest</h1>
        <p className="text-xs font-mono text-[#646A7A] mt-1">Run a strategy on Kraken OHLC history (1h candles)</p>
      </div>

      <form onSubmit={onSubmit} className="panel p-5 grid grid-cols-1 md:grid-cols-6 gap-4" data-testid="backtest-form">
        <div className="md:col-span-2">
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Pair</label>
          <Input value={form.symbol} onChange={(e) => set("symbol", e.target.value.toUpperCase())}
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="bt-symbol" />
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Start</label>
          <Input type="date" value={form.start_date} onChange={(e) => set("start_date", e.target.value)}
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="bt-start" />
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">End</label>
          <Input type="date" value={form.end_date} onChange={(e) => set("end_date", e.target.value)}
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="bt-end" />
        </div>
        <div className="md:col-span-2">
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Strategy</label>
          <Select value={form.strategy} onValueChange={(v) => set("strategy", v)}>
            <SelectTrigger className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="bt-strategy">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-[#12141A] border-[#222630] font-mono text-xs">
              {STRATS.map((s) => <SelectItem key={s} value={s} className="font-mono">{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Max pos USD</label>
          <Input type="number" value={form.max_position_size_usd} onChange={(e) => set("max_position_size_usd", parseFloat(e.target.value) || 0)}
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="bt-maxpos" />
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Stop-loss %</label>
          <Input type="number" step="0.1" value={form.stop_loss_percent} onChange={(e) => set("stop_loss_percent", parseFloat(e.target.value) || 0)}
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="bt-sl" />
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Take-profit %</label>
          <Input type="number" step="0.1" value={form.take_profit_percent} onChange={(e) => set("take_profit_percent", parseFloat(e.target.value) || 0)}
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="bt-tp" />
        </div>
        <div className="md:col-span-3 flex items-end">
          <Button type="submit" disabled={running} data-testid="bt-submit"
            className="w-full bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#08090C] rounded-sm font-mono uppercase tracking-wider text-xs h-9">
            <Play className="w-3.5 h-3.5 mr-2" /> {running ? "Running…" : "Run backtest"}
          </Button>
        </div>
      </form>

      {result && (
        <div className="space-y-4" data-testid="backtest-results">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Metric label="Return" value={`${result.metrics.return_pct >= 0 ? "+" : ""}${result.metrics.return_pct}%`}
              tone={result.metrics.return_pct >= 0 ? "profit" : "loss"} />
            <Metric label="Sharpe" value={result.metrics.sharpe} />
            <Metric label="Max DD" value={`${result.metrics.max_drawdown_pct}%`} tone="loss" />
            <Metric label="Win rate" value={`${(result.metrics.win_rate * 100).toFixed(1)}%`} />
            <Metric label="Trades" value={result.metrics.total_trades} sub={`source ${result.data_source || "live"}`} />
          </div>
          <div className="panel p-5">
            <div className="text-xs font-mono uppercase tracking-widest text-[#38BDF8] mb-3">Equity curve</div>
            <div style={{ width: "100%", height: 360, minHeight: 360 }}>
              <ResponsiveContainer width="100%" height="100%" minHeight={360}>
                <LineChart data={result.equity_curve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222630" />
                  <XAxis dataKey="bar" stroke="#646A7A" fontSize={10} tick={{ fontFamily: "JetBrains Mono" }} />
                  <YAxis stroke="#646A7A" fontSize={10} tick={{ fontFamily: "JetBrains Mono" }} domain={["auto", "auto"]} />
                  <Tooltip
                    contentStyle={{ background: "#12141A", border: "1px solid #222630", borderRadius: 2, fontFamily: "JetBrains Mono", fontSize: 11 }}
                    labelStyle={{ color: "#A0A5B5" }}
                    itemStyle={{ color: "#fafafa" }}
                  />
                  <Line type="monotone" dataKey="equity" stroke="#38BDF8" strokeWidth={1.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
