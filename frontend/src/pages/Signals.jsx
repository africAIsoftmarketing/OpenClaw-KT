import { useEffect, useMemo, useState } from "react";
import { getSignals } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Search } from "lucide-react";

export default function Signals() {
  const [signals, setSignals] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const tick = async () => {
      try {
        const data = await getSignals(100);
        setSignals(data);
      } finally {
        setLoading(false);
      }
    };
    tick();
    const id = setInterval(tick, 10000);
    return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    if (!q.trim()) return signals;
    const s = q.toLowerCase();
    return signals.filter((x) =>
      x.symbol.toLowerCase().includes(s) ||
      x.strategy.toLowerCase().includes(s) ||
      x.llm_model.toLowerCase().includes(s) ||
      x.status.toLowerCase().includes(s)
    );
  }, [signals, q]);

  return (
    <div className="space-y-4" data-testid="signals-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Signals</h1>
          <p className="text-xs font-mono text-zinc-500 mt-1">Last {signals.length} signals · refresh 10s</p>
        </div>
        <div className="relative w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <Input
            placeholder="filter symbol / strategy / model"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            data-testid="signals-filter"
            className="bg-black border-zinc-800 font-mono text-xs rounded-sm h-9 pl-9"
          />
        </div>
      </div>

      <div className="panel overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-zinc-800 hover:bg-transparent">
              <TableHead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Timestamp</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Symbol</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Action</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Conf.</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Price USD</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Strategy</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Status</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">LLM model</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow><TableCell colSpan={8} className="text-center text-zinc-500 font-mono text-xs py-6">loading…</TableCell></TableRow>
            )}
            {!loading && filtered.length === 0 && (
              <TableRow><TableCell colSpan={8} className="text-center text-zinc-500 font-mono text-xs py-6">no signals match.</TableCell></TableRow>
            )}
            {filtered.map((s) => (
              <TableRow key={s.id} className="border-zinc-800 hover:bg-zinc-900/60" data-testid={`signal-row-${s.id}`}>
                <TableCell className="font-mono text-xs tabular-nums text-zinc-500">
                  {new Date(s.timestamp).toLocaleString()}
                </TableCell>
                <TableCell className="font-mono text-xs text-zinc-100">{s.symbol}</TableCell>
                <TableCell className={`font-mono text-xs font-bold ${s.action === "BUY" ? "sig-buy" : "sig-sell"}`}>{s.action}</TableCell>
                <TableCell className="font-mono text-xs tabular-nums">{(s.confidence * 100).toFixed(1)}%</TableCell>
                <TableCell className="font-mono text-xs tabular-nums text-zinc-300">{s.price_usd?.toFixed?.(4) ?? "—"}</TableCell>
                <TableCell className="font-mono text-xs text-zinc-400">{s.strategy}</TableCell>
                <TableCell>
                  <Badge variant="outline" className={`rounded-sm font-mono uppercase tracking-wider text-[9px] px-1.5 py-0 ${
                    s.status === "executed" ? "border-emerald-800 text-emerald-400" :
                    s.status === "rejected" ? "border-red-800 text-red-400" :
                    "border-amber-800 text-amber-400"}`}>{s.status}</Badge>
                </TableCell>
                <TableCell className="font-mono text-xs text-zinc-500 truncate max-w-[220px]" title={s.llm_model}>{s.llm_model}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
