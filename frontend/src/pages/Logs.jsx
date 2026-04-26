import { useEffect, useRef, useState } from "react";
import { getLogs, wsUrl } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Pause, Play, Trash2, Download, Radio } from "lucide-react";

const LEVEL_COLOR = {
  INFO: "text-zinc-300",
  WARN: "text-amber-400",
  ERROR: "text-red-500",
  SIGNAL: "text-emerald-400",
};

export default function Logs() {
  const [logs, setLogs] = useState([]);
  const [paused, setPaused] = useState(false);
  const [connected, setConnected] = useState(false);
  const panelRef = useRef(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    let ws;
    let cancelled = false;

    const boot = async () => {
      try {
        const initial = await getLogs(200);
        if (!cancelled) setLogs(initial);
      } catch {}
      try {
        ws = new WebSocket(wsUrl());
        ws.onopen = () => setConnected(true);
        ws.onclose = () => setConnected(false);
        ws.onerror = () => setConnected(false);
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (pausedRef.current) return;
            setLogs((prev) => [...prev.slice(-499), msg]);
          } catch {}
        };
      } catch {
        setConnected(false);
      }
    };

    boot();
    return () => {
      cancelled = true;
      try { ws && ws.close(); } catch {}
    };
  }, []);

  useEffect(() => {
    if (!paused && panelRef.current) {
      panelRef.current.scrollTop = panelRef.current.scrollHeight;
    }
  }, [logs, paused]);

  const download = () => {
    const content = logs.map((l) => `${l.ts} [${l.level}] ${l.message}`).join("\n");
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `openclaw-logs-${new Date().toISOString().slice(0,19)}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4" data-testid="logs-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Live logs</h1>
          <p className="text-xs font-mono text-zinc-500 mt-1 flex items-center gap-2">
            <Radio className={`w-3 h-3 ${connected ? "text-emerald-400" : "text-zinc-500"}`} />
            {connected ? "connected via websocket" : "polling fallback"} · {logs.length} lines
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setPaused((p) => !p)}
            data-testid="logs-pause-btn"
            className="bg-zinc-900 border-zinc-800 hover:bg-zinc-800 rounded-sm text-xs font-mono uppercase tracking-wider"
          >
            {paused ? <Play className="w-3.5 h-3.5 mr-2" /> : <Pause className="w-3.5 h-3.5 mr-2" />}
            {paused ? "Resume" : "Pause"}
          </Button>
          <Button
            variant="outline"
            onClick={() => setLogs([])}
            data-testid="logs-clear-btn"
            className="bg-zinc-900 border-zinc-800 hover:bg-zinc-800 rounded-sm text-xs font-mono uppercase tracking-wider"
          >
            <Trash2 className="w-3.5 h-3.5 mr-2" /> Clear
          </Button>
          <Button
            onClick={download}
            data-testid="logs-download-btn"
            className="bg-amber-500 hover:bg-amber-600 text-zinc-950 rounded-sm text-xs font-mono uppercase tracking-wider"
          >
            <Download className="w-3.5 h-3.5 mr-2" /> Download
          </Button>
        </div>
      </div>

      <div
        ref={panelRef}
        data-testid="logs-panel"
        className="bg-black border border-zinc-800 rounded-sm p-4 font-mono text-xs overflow-y-auto"
        style={{ minHeight: 600, maxHeight: "72vh" }}
      >
        {logs.length === 0 && <div className="text-zinc-600">waiting for logs…</div>}
        {logs.map((l, i) => (
          <div key={i} className="flex gap-3 leading-5">
            <span className="text-zinc-600 shrink-0">{(l.ts || "").slice(11, 19)}</span>
            <span className={`shrink-0 w-14 ${LEVEL_COLOR[l.level] || "text-zinc-300"}`}>
              [{l.level}]
            </span>
            <span className={LEVEL_COLOR[l.level] || "text-zinc-300"}>{l.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
