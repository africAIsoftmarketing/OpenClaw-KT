"""OpenClaw KT Droplet FastAPI Backend (:8001).

Secured via X-OpenClaw-Secret header. Install on fresh Ubuntu 24.04 via install-droplet-linux-kt.sh.
"""
from fastapi import FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import os, json, asyncio, subprocess, time, uuid
from datetime import datetime, timezone
from pathlib import Path

CONFIG_PATH = Path(os.environ.get("OPENCLAW_CONFIG", "/root/.openclaw-kt/config.env"))
SIGNALS_PATH = Path(os.environ.get("OPENCLAW_SIGNALS", "/root/.openclaw-kt/logs/signals.json"))
LOG_PATH = Path(os.environ.get("OPENCLAW_LOG", "/root/.openclaw-kt/logs/engine.log"))
# DROPLET_SECRET_KT is the canonical secret; DROPLET_SECRET kept as fallback for backward compat
DROPLET_SECRET = os.environ.get("DROPLET_SECRET_KT") or os.environ.get("DROPLET_SECRET", "change-me-droplet-secret")
API_PORT = int(os.environ.get("API_PORT", "8001"))
BOT_ID = os.environ.get("BOT_ID", "kt")

app = FastAPI(title="OpenClaw KT Droplet API")


def require_secret(x_openclaw_secret: Optional[str] = Header(None)):
    if x_openclaw_secret != DROPLET_SECRET:
        raise HTTPException(401, "Invalid X-OpenClaw-Secret")


def _load_env() -> Dict[str, str]:
    if not CONFIG_PATH.exists():
        return {}
    out = {}
    for line in CONFIG_PATH.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def _write_env(values: Dict[str, str]):
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    lines = [f"{k}={v}" for k, v in values.items()]
    CONFIG_PATH.write_text("\n".join(lines) + "\n")
    CONFIG_PATH.chmod(0o600)


def _systemctl(action: str, unit: str) -> Dict[str, Any]:
    try:
        res = subprocess.run(["systemctl", action, unit], capture_output=True, text=True, timeout=15)
        return {"ok": res.returncode == 0, "stdout": res.stdout, "stderr": res.stderr}
    except Exception as e:
        return {"ok": False, "error": str(e)}


# ────── Models ──────
class ConfigUpdate(BaseModel):
    values: Dict[str, str]


class BacktestReq(BaseModel):
    symbol: str
    start_date: str
    end_date: str
    strategy: str = "sma_cross"


# ────── Endpoints ──────
@app.get("/health")
async def health():
    return {"status": "ok", "bot": BOT_ID, "port": API_PORT, "platform": "linux",
            "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get("/bots/status", dependencies=[])
async def bots_status(x_openclaw_secret: Optional[str] = Header(None)):
    require_secret(x_openclaw_secret)
    running = _systemctl("is-active", "openclaw-kt")["stdout"].strip() == "active"
    signals = []
    if SIGNALS_PATH.exists():
        try:
            signals = json.loads(SIGNALS_PATH.read_text())
        except Exception:
            signals = []
    last = signals[-1] if signals else None
    return {
        "running": running,
        "last_signal_at": last.get("timestamp") if last else None,
        "last_llm_model": last.get("llm_model") if last else None,
        "open_positions": 0,
        "daily_pnl_cad": 0.0,
    }


@app.post("/bots/kt/start")
async def bot_start(x_openclaw_secret: Optional[str] = Header(None)):
    require_secret(x_openclaw_secret)
    return _systemctl("start", "openclaw-kt")


@app.post("/bots/kt/stop")
async def bot_stop(x_openclaw_secret: Optional[str] = Header(None)):
    require_secret(x_openclaw_secret)
    return _systemctl("stop", "openclaw-kt")


@app.get("/config/kt")
async def config_get(x_openclaw_secret: Optional[str] = Header(None)):
    require_secret(x_openclaw_secret)
    return {"values": _load_env()}


@app.put("/config/kt")
async def config_put(update: ConfigUpdate, x_openclaw_secret: Optional[str] = Header(None)):
    require_secret(x_openclaw_secret)
    cur = _load_env()
    cur.update(update.values)
    _write_env(cur)
    _systemctl("restart", "openclaw-kt")
    return {"ok": True, "values": cur}


@app.get("/signals")
async def signals_get(x_openclaw_secret: Optional[str] = Header(None)):
    require_secret(x_openclaw_secret)
    if not SIGNALS_PATH.exists():
        return []
    try:
        return json.loads(SIGNALS_PATH.read_text())[-100:]
    except Exception:
        return []


@app.get("/logs/kt")
async def logs_get(limit: int = 200, x_openclaw_secret: Optional[str] = Header(None)):
    """Return the last N log lines from engine.log as JSON array."""
    require_secret(x_openclaw_secret)
    if not LOG_PATH.exists():
        return []
    try:
        lines = LOG_PATH.read_text().splitlines()[-max(1, min(limit, 500)):]
    except Exception:
        return []
    out = []
    for line in lines:
        if not line.strip():
            continue
        level = "INFO"
        up = line.upper()
        if "ERROR" in up: level = "ERROR"
        elif "WARN" in up: level = "WARN"
        elif "SIGNAL" in up: level = "SIGNAL"
        out.append({"ts": datetime.now(timezone.utc).isoformat(), "level": level, "message": line})
    return out


@app.post("/backtest")
async def backtest(req: BacktestReq, x_openclaw_secret: Optional[str] = Header(None)):
    require_secret(x_openclaw_secret)
    # Minimal stub — integrate with your strategy runner later
    return {
        "id": str(uuid.uuid4()), "symbol": req.symbol,
        "start_date": req.start_date, "end_date": req.end_date,
        "strategy": req.strategy,
        "metrics": {"sharpe": 0, "max_drawdown_pct": 0, "win_rate": 0, "total_trades": 0},
        "equity_curve": [],
        "note": "Implement backtest runner in ~/.openclaw-kt/openclaw/core/backtest.py",
    }


@app.websocket("/logs/kt/stream")
async def ws_logs(websocket: WebSocket):
    token = websocket.query_params.get("secret")
    if token != DROPLET_SECRET:
        await websocket.close(code=4401); return
    await websocket.accept()
    pos = 0
    if LOG_PATH.exists():
        pos = LOG_PATH.stat().st_size
    try:
        while True:
            await asyncio.sleep(1.0)
            if not LOG_PATH.exists():
                continue
            size = LOG_PATH.stat().st_size
            if size < pos: pos = 0
            if size == pos: continue
            with LOG_PATH.open("r") as f:
                f.seek(pos)
                chunk = f.read()
                pos = f.tell()
            for line in chunk.splitlines():
                if not line.strip(): continue
                level = "INFO"
                up = line.upper()
                if "ERROR" in up: level = "ERROR"
                elif "WARN" in up: level = "WARN"
                elif "SIGNAL" in up: level = "SIGNAL"
                await websocket.send_json({
                    "ts": datetime.now(timezone.utc).isoformat(),
                    "level": level, "message": line,
                })
    except WebSocketDisconnect:
        return
