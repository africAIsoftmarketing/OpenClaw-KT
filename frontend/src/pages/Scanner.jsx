import { useEffect, useState } from "react";
import { getScanner } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Search, RefreshCw, TrendingUp, TrendingDown } from "lucide-react";
import { toast } from "sonner";

const SORTS = [
  { id: "volume", label: "Volume 24h" },
  { id: "volatility", label: "Volatility" },
  { id: "change", label: "% Change 24h" },
  { id: "momentum", label: "Momentum" },
  { id: "trades", label: "Trade count" },
];

const QUOTES = ["USD", "EUR"];

export default function Scanner() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("");
  const [quote, setQuote] = useState("USD");
  const [sortBy, setSortBy] = useState("volume");
  const [minVolume, setMinVolume] = useState(1000000);

  const refresh = async () => {
    setLoading(true);
    try {
      const r = await getScanner({ quote, min_volume: minVolume, sort_by: sortBy, limit: 100 });
      setRows(r.results || []);
    } catch (e) {
      toast.error("Scanner failed: " + (e?.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refresh(); /* eslint-disable-next-line */ }, [quote, sortBy, minVolume]);

  const filtered = rows.filter((r) => {
    if (!filter.trim()) return true;
    const f = filter.toLowerCase();
    return r.wsname.toLowerCase().includes(f) || (r.base || "").toLowerCase().includes(f);
  });

  return (
    <div className="space-y-4" data-testid="scanner-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Market Scanner</h1>
          <p className="text-xs font-mono text-[#646A7A] mt-1">
            Live scrape of Kraken pairs · ranked by volume / volatility / momentum · {rows.length} results
          </p>
        </div>
        <Button onClick={refresh} disabled={loading} data-testid="scanner-refresh-btn"
          className="bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#08090C] rounded-sm font-mono uppercase tracking-wider text-xs">
          <RefreshCw className={`w-3.5 h-3.5 mr-2 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Scanning…" : "Refresh"}
        </Button>
      </div>

      <div className="panel p-4 grid grid-cols-1 md:grid-cols-4 gap-3" data-testid="scanner-controls">
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Quote currency</label>
          <Select value={quote} onValueChange={setQuote}>
            <SelectTrigger className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="scanner-quote-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-[#12141A] border-[#222630] font-mono text-xs">
              {QUOTES.map((q) => <SelectItem key={q} value={q} className="font-mono">{q}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Sort by</label>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="scanner-sort-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-[#12141A] border-[#222630] font-mono text-xs">
              {SORTS.map((s) => <SelectItem key={s.id} value={s.id} className="font-mono">{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Min volume USD</label>
          <Input type="number" value={minVolume} onChange={(e) => setMinVolume(parseFloat(e.target.value) || 0)}
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="scanner-min-volume" />
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Filter pair / base</label>
          <div className="relative mt-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#646A7A]" />
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="BTC, ETH, SOL…"
              className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 pl-9" data-testid="scanner-filter" />
          </div>
        </div>
      </div>

      <div className="panel overflow-x-auto" data-testid="scanner-table">
        <table className="w-full text-xs font-mono tabular-nums">
          <thead>
            <tr className="border-b border-[#222630] text-[10px] uppercase tracking-widest text-[#646A7A]">
              <th className="text-left px-3 py-2">Pair</th>
              <th className="text-right px-3 py-2">Price</th>
              <th className="text-right px-3 py-2">24h %</th>
              <th className="text-right px-3 py-2">Volat. %</th>
              <th className="text-right px-3 py-2">Vol 24h</th>
              <th className="text-right px-3 py-2">Vol USD</th>
              <th className="text-right px-3 py-2">Trades</th>
              <th className="text-right px-3 py-2">High</th>
              <th className="text-right px-3 py-2">Low</th>
            </tr>
          </thead>
          <tbody>
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={9} className="text-center text-[#646A7A] py-6">No pairs match.</td></tr>
            )}
            {filtered.map((r) => (
              <tr key={r.pair} className="border-b border-[#222630] hover:bg-[#1A1D24]" data-testid={`scanner-row-${r.pair}`}>
                <td className="px-3 py-1.5 text-zinc-100">{r.wsname}</td>
                <td className="px-3 py-1.5 text-right text-zinc-100">{r.price.toLocaleString(undefined, { maximumFractionDigits: 6 })}</td>
                <td className={`px-3 py-1.5 text-right ${r.change_24h_pct >= 0 ? "sig-buy" : "sig-sell"}`}>
                  <span className="inline-flex items-center gap-1">
                    {r.change_24h_pct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                    {r.change_24h_pct.toFixed(2)}%
                  </span>
                </td>
                <td className="px-3 py-1.5 text-right text-amber-400">{r.volatility_pct.toFixed(2)}%</td>
                <td className="px-3 py-1.5 text-right text-zinc-300">{r.volume_24h.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                <td className="px-3 py-1.5 text-right text-zinc-300">${r.volume_24h_usd.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                <td className="px-3 py-1.5 text-right text-[#646A7A]">{r.trades_24h.toLocaleString()}</td>
                <td className="px-3 py-1.5 text-right text-[#646A7A]">{r.high_24h}</td>
                <td className="px-3 py-1.5 text-right text-[#646A7A]">{r.low_24h}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
