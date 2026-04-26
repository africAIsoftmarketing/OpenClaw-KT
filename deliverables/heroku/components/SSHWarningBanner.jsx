"use client";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/client";
import { AlertTriangle, X } from "lucide-react";

const DISMISS_KEY = "oc_ssh_warning_dismissed";

export default function SSHWarningBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && sessionStorage.getItem(DISMISS_KEY)) return;
    apiGet("/droplet/status")
      .then((s) => setShow(!s.configured))
      .catch(() => setShow(false));
  }, []);

  if (!show) return null;

  return (
    <div className="bg-amber-950/90 border-b border-amber-800 text-amber-200 text-xs font-mono py-2 px-4 flex items-center justify-center gap-3" data-testid="ssh-warning-banner">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      <span>
        <strong>Remote control disabled</strong> — add <code className="text-amber-400">DROPLET_SSH_PASSWORD</code> to Heroku Config Vars to enable start/stop/restart from this dashboard.
      </span>
      <button
        onClick={() => { sessionStorage.setItem(DISMISS_KEY, "1"); setShow(false); }}
        className="ml-3 text-amber-300 hover:text-amber-100 bg-transparent border-none"
        data-testid="ssh-warning-dismiss"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
