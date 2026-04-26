"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clientAuth } from "@/lib/client";
import { Lock } from "lucide-react";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => { if (clientAuth.get()) router.replace("/"); }, [router]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setErr("");
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!r.ok) throw new Error("invalid");
      const d = await r.json();
      clientAuth.set(d.token);
      router.push("/");
    } catch {
      setErr("Invalid password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm panel p-8 space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-amber-500 rounded-sm flex items-center justify-center">
              <span className="text-zinc-950 font-bold">O</span>
            </div>
            <span className="font-semibold tracking-tight">OpenClaw</span>
            <span className="text-[10px] text-zinc-500 font-mono uppercase tracking-widest">KT Edition</span>
          </div>
          <h1 className="text-lg font-medium tracking-tight mt-4">Sign in</h1>
          <p className="text-xs text-zinc-500 font-mono">DASHBOARD_PASSWORD required</p>
        </div>
        <div className="space-y-2">
          <label className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Password</label>
          <div className="relative">
            <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 z-10" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              style={{ paddingLeft: 32 }} autoFocus />
          </div>
          {err && <p className="text-xs text-red-400 font-mono">{err}</p>}
        </div>
        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
