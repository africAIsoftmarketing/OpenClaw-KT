import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  Activity, Settings2, ScrollText, Cpu, Radio, LineChart, Power, Circle,
  Search, Wallet, Bell,
} from "lucide-react";
import { auth, getHealth, getStatus } from "@/lib/api";
import OfflineBanner from "@/components/OfflineBanner";

const nav = [
  { to: "/", label: "Dashboard", icon: Activity, end: true, id: "dashboard" },
  { to: "/scanner", label: "Scanner", icon: Search, id: "scanner" },
  { to: "/trading", label: "Trading", icon: Wallet, id: "trading" },
  { to: "/signals", label: "Signals", icon: Radio, id: "signals" },
  { to: "/alerts", label: "Alerts", icon: Bell, id: "alerts" },
  { to: "/backtest", label: "Backtest", icon: LineChart, id: "backtest" },
  { to: "/logs", label: "Logs", icon: ScrollText, id: "logs" },
  { to: "/models", label: "Models", icon: Cpu, id: "models" },
  { to: "/config", label: "Config", icon: Settings2, id: "config" },
];

export default function Layout() {
  const navigate = useNavigate();
  const [online, setOnline] = useState(true);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        await getHealth();
        const s = await getStatus();
        if (!cancelled) { setOnline(true); setRunning(!!s.running); }
      } catch {
        if (!cancelled) setOnline(false);
      }
    };
    tick();
    const id = setInterval(tick, 10000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const handleLogout = () => {
    auth.clear();
    navigate("/login");
  };

  return (
    <div className="flex min-h-screen">
      <aside className="w-64 shrink-0 border-r border-[#222630] bg-[#0B0D12] flex flex-col" data-testid="sidebar">
        <div className="px-5 py-5 border-b border-[#222630]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-[#38BDF8] rounded-sm flex items-center justify-center">
              <span className="text-[#08090C] font-bold text-sm">K</span>
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight">OpenClaw</div>
              <div className="text-[10px] text-[#646A7A] font-mono uppercase tracking-widest">KT · Kraken</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              data-testid={`nav-${n.id}`}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-sm text-sm transition-colors duration-150 ${
                  isActive
                    ? "bg-[#12141A] text-[#38BDF8] border-l-2 border-[#38BDF8]"
                    : "text-[#A0A5B5] hover:bg-[#12141A] hover:text-zinc-100"
                }`
              }
            >
              <n.icon className="w-4 h-4" />
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="p-3 border-t border-[#222630] space-y-2">
          <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-mono" data-testid="bot-status-indicator">
            <Circle className={`w-2 h-2 ${running ? "fill-[#38BDF8] text-[#38BDF8]" : "fill-zinc-600 text-zinc-600"}`} />
            <span className="text-[#A0A5B5]">BOT</span>
            <span className={running ? "text-[#38BDF8]" : "text-[#646A7A]"}>
              {running ? "RUNNING" : "STOPPED"}
            </span>
          </div>
          <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-mono" data-testid="backend-status-indicator">
            <Circle className={`w-2 h-2 ${online ? "fill-[#38BDF8] text-[#38BDF8]" : "fill-[#F43F5E] text-[#F43F5E]"}`} />
            <span className="text-[#A0A5B5]">API</span>
            <span className={online ? "text-[#38BDF8]" : "text-[#F43F5E]"}>
              {online ? "ONLINE" : "OFFLINE"}
            </span>
          </div>
          <button
            onClick={handleLogout}
            data-testid="logout-btn"
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#A0A5B5] hover:text-zinc-100 hover:bg-[#12141A] rounded-sm transition-colors"
          >
            <Power className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-x-hidden">
        {!online && <OfflineBanner />}
        <div className="p-6 max-w-[1600px] mx-auto">
          <Outlet context={{ online, running }} />
        </div>
      </main>
    </div>
  );
}
