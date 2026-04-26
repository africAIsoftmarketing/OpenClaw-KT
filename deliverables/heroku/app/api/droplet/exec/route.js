import { NextResponse } from "next/server";
import { NodeSSH } from "node-ssh";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";

// STRICT whitelist — only these command keys are acceptable.
// The client sends a KEY (e.g. "restart-kt"), never a raw shell string.
const ALLOWED_COMMANDS = {
  "restart-kt":  "systemctl restart openclaw-kt",
  "start-kt":    "systemctl start openclaw-kt",
  "stop-kt":     "systemctl stop openclaw-kt",
  "restart-api": "systemctl restart openclaw-api",
  "status-kt":   "systemctl status openclaw-kt --no-pager",
  "status-api":  "systemctl status openclaw-api --no-pager",
  "logs-kt":     "journalctl -u openclaw-kt -n 50 --no-pager",
  "logs-api":    "journalctl -u openclaw-api -n 50 --no-pager",
};

function dropletHostFromEnv() {
  if (process.env.DROPLET_HOST) return process.env.DROPLET_HOST;
  // Derive from DROPLET_URL (strip scheme + port)
  const u = process.env.DROPLET_URL || "";
  return u.replace(/^https?:\/\//, "").replace(/:\d+.*$/, "").replace(/\/.*$/, "");
}

export async function POST(req) {
  if (!(await requireAuth(req))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }
  const commandKey = body?.command;

  if (typeof commandKey !== "string" || !Object.prototype.hasOwnProperty.call(ALLOWED_COMMANDS, commandKey)) {
    return NextResponse.json({ error: "Command not allowed", allowed: Object.keys(ALLOWED_COMMANDS) }, { status: 400 });
  }

  const host = dropletHostFromEnv();
  const username = process.env.DROPLET_USER || "root";
  const password = process.env.DROPLET_SSH_PASSWORD;

  if (!host || !password) {
    return NextResponse.json({
      error: "SSH not configured",
      detail: "Set DROPLET_HOST and DROPLET_SSH_PASSWORD in Heroku Config Vars to enable remote control",
    }, { status: 503 });
  }

  const shellCmd = ALLOWED_COMMANDS[commandKey];
  console.log("[SSH EXEC]", commandKey, "→", shellCmd, "at", new Date().toISOString());

  const ssh = new NodeSSH();
  try {
    await ssh.connect({
      host, username, password,
      readyTimeout: 10000,
      tryKeyboard: true, // servers with PasswordAuthentication via kb-interactive
    });
    const result = await ssh.execCommand(shellCmd);
    try { ssh.dispose(); } catch {}
    return NextResponse.json({
      success: true,
      command: commandKey,
      shell: shellCmd,
      stdout: result.stdout || "",
      stderr: result.stderr || "",
      code: result.code,
    });
  } catch (err) {
    try { ssh.dispose(); } catch {}
    console.error("[SSH EXEC] failed:", commandKey, err.message);
    return NextResponse.json({
      error: "SSH connection failed",
      detail: err.message || String(err),
    }, { status: 502 });
  }
}

// GET returns the list of allowed commands (useful for debugging; auth required)
export async function GET(req) {
  if (!(await requireAuth(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ allowed_commands: Object.keys(ALLOWED_COMMANDS) });
}
