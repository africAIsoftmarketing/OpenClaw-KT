"use client";
import { useEffect, useMemo, useState } from "react";
import Sidebar from "@/components/Sidebar";
import { apiGet } from "@/lib/client";
import { Search } from "lucide-react";

export default function SignalsPage() {
  const [signals, setSignals] = useState([]);
  const [q, setQ] = useState("");

  useEffect(() => {
    const tick = () => apiGet("/signals?limit=100").then(setSignals).catch(() => {});
    tick(); const id = setInterval(tick, 10000); return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    if (!q.trim()) return signals;
    const s = q.toLowerCase();
    return signals.filter((x) =>
      x.symbol.toLowerCase().includes(s) || x.strategy.toLowerCase().includes(s) ||
      x.llm_model.toLowerCase().includes(s) || x.status.toLowerCase().includes(s));
  }, [signals, q]);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 p-6 max-w-[1600px] mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Signals</h1>
            <p className="text-xs font-mono text-zinc-500 mt-1">Last {signals.length} · refresh 10s</p>
          </div>
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 z-10" />
            <input placeholder="filter…" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 32 }} />
          </div>
        </div>
        <div className="panel overflow-hidden">
          <table className="w-full text-xs font-mono">
            <thead>
              <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-widest text-zinc-500">
                {["Timestamp", "Symbol", "Action", "Conf.", "Price CAD", "Strategy", "Status", "LLM model"].map((h) => (
                  <th key={h} className="px-3 py-2 text-left font-normal">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-zinc-500">no signals match.</td></tr>}
              {filtered.map((s) => (
                <tr key={s.id} className="border-b border-zinc-800 hover:bg-zinc-900/60">
                  <td className="px-3 py-1.5 tabular-nums text-zinc-500">{new Date(s.timestamp).toLocaleString()}</td>
                  <td className="px-3 py-1.5 text-zinc-100">{s.symbol}</td>
                  <td className={`px-3 py-1.5 font-bold ${s.action === "BUY" ? "sig-buy" : "sig-sell"}`}>{s.action}</td>
                  <td className="px-3 py-1.5 tabular-nums">{(s.confidence * 100).toFixed(1)}%</td>
                  <td className="px-3 py-1.5 tabular-nums text-zinc-300">{s.price_cad?.toFixed?.(2) ?? "—"}</td>
                  <td className="px-3 py-1.5 text-zinc-400">{s.strategy}</td>
                  <td className="px-3 py-1.5">
                    <span className={`badge ${s.status === "executed" ? "border-emerald-800 text-emerald-400" : s.status === "rejected" ? "border-red-800 text-red-400" : "border-amber-800 text-amber-400"}`}>{s.status}</span>
                  </td>
                  <td className="px-3 py-1.5 text-zinc-500 truncate max-w-[220px]">{s.llm_model}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
