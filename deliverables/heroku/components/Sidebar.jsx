"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, Settings2, ScrollText, Cpu, Radio, LineChart, Power, Circle } from "lucide-react";
import { apiGet, clientAuth } from "@/lib/client";

const nav = [
  { href: "/", label: "Dashboard", icon: Activity, id: "dashboard" },
  { href: "/config", label: "Config", icon: Settings2, id: "config" },
  { href: "/logs", label: "Logs", icon: ScrollText, id: "logs" },
  { href: "/models", label: "Models", icon: Cpu, id: "models" },
  { href: "/signals", label: "Signals", icon: Radio, id: "signals" },
  { href: "/backtest", label: "Backtest", icon: LineChart, id: "backtest" },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const tick = async () => {
      try {
        await fetch("/api/backends/health").then((r) => r.json());
        const s = await apiGet("/bots/status");
        setOnline(true);
        setRunning(!!s.running);
      } catch {
        setOnline(false);
      }
    };
    tick();
    const id = setInterval(tick, 10000);
    return () => clearInterval(id);
  }, []);

  const logout = () => {
    clientAuth.clear();
    router.push("/login");
  };

  return (
    <aside className="w-64 shrink-0 border-r border-zinc-800 bg-zinc-950 flex flex-col min-h-screen">
      <div className="px-5 py-5 border-b border-zinc-800 flex items-center gap-2">
        <div className="w-7 h-7 bg-amber-500 rounded-sm flex items-center justify-center">
          <span className="text-zinc-950 font-bold text-sm">O</span>
        </div>
        <div>
          <div className="text-sm font-semibold tracking-tight">OpenClaw</div>
          <div className="text-[10px] text-zinc-500 font-mono uppercase tracking-widest">QT Edition</div>
        </div>
      </div>
      <nav className="flex-1 p-2 space-y-0.5">
        {nav.map((n) => {
          const active = pathname === n.href || (n.href !== "/" && pathname.startsWith(n.href));
          return (
            <Link key={n.href} href={n.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-sm text-sm transition-colors ${
                active ? "bg-zinc-800 text-amber-400 border-l-2 border-amber-500" : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
              }`}>
              <n.icon className="w-4 h-4" />
              <span>{n.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="p-3 border-t border-zinc-800 space-y-2 font-mono text-xs">
        <div className="flex items-center gap-2 px-2 py-1.5">
          <Circle className={`w-2 h-2 ${running ? "fill-emerald-400 text-emerald-400" : "fill-zinc-600 text-zinc-600"}`} />
          <span className="text-zinc-400">BOT</span>
          <span className={running ? "text-emerald-400" : "text-zinc-500"}>{running ? "RUNNING" : "STOPPED"}</span>
        </div>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <Circle className={`w-2 h-2 ${online ? "fill-emerald-400 text-emerald-400" : "fill-red-500 text-red-500"}`} />
          <span className="text-zinc-400">API</span>
          <span className={online ? "text-emerald-400" : "text-red-400"}>{online ? "ONLINE" : "OFFLINE"}</span>
        </div>
        <button onClick={logout} className="w-full flex items-center gap-2 px-3 py-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 rounded-sm">
          <Power className="w-3.5 h-3.5" /> Logout
        </button>
      </div>
    </aside>
  );
}
