import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { login, auth } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Lock } from "lucide-react";
import { toast } from "sonner";

export default function Login() {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!password) return;
    setLoading(true);
    try {
      const res = await login(password);
      auth.setToken(res.token);
      toast.success("Authenticated");
      navigate("/");
    } catch {
      toast.error("Invalid password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#08090C] p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm bg-[#12141A] border border-[#222630] rounded-sm p-8 space-y-6"
        data-testid="login-form"
      >
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-[#38BDF8] rounded-sm flex items-center justify-center">
              <span className="text-[#08090C] font-bold">K</span>
            </div>
            <span className="font-semibold tracking-tight">OpenClaw</span>
            <span className="text-[10px] text-[#646A7A] font-mono uppercase tracking-widest">KT · Kraken</span>
          </div>
          <h1 className="text-lg font-medium tracking-tight mt-4">Sign in</h1>
          <p className="text-xs text-[#646A7A] font-mono">DASHBOARD_PASSWORD required · 24/7 crypto</p>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-mono uppercase tracking-wider text-[#A0A5B5]">Password</label>
          <div className="relative">
            <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#646A7A]" />
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="bg-black border-[#222630] font-mono pl-9 rounded-sm"
              data-testid="login-password-input"
              autoFocus
            />
          </div>
          <p className="text-[10px] text-[#646A7A] font-mono">hint: default is openclaw2026</p>
        </div>

        <Button
          type="submit"
          disabled={loading}
          data-testid="login-submit-btn"
          className="w-full bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#08090C] font-medium rounded-sm"
        >
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
