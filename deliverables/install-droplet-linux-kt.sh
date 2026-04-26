#!/usr/bin/env bash
# ============================================================
# OpenClaw KT — Ubuntu 24.04 install (cohabits with OpenClaw QT)
# Installs: KT bot in /root/.openclaw-kt/, FastAPI backend on port 8001
# in /root/openclaw-api-kt/, systemd services openclaw-kt + openclaw-api-kt.
#
# IMPORTANT: This script NEVER touches an existing OpenClaw QT install.
# Protected paths: /root/.openclaw-qt, /root/openclaw-api,
#                  /etc/systemd/system/openclaw-qt.service,
#                  /etc/systemd/system/openclaw-api.service.
#
# Run as root on a Droplet:
#   bash install-droplet-linux-kt.sh
# ============================================================
set -Eeuo pipefail
trap 'echo "[FAIL] line $LINENO: $BASH_COMMAND"' ERR

DROPLET_IP="$(hostname -I | awk '{print $1}')"
DROPLET_SECRET_KT="${DROPLET_SECRET_KT:-${DROPLET_SECRET:-$(openssl rand -hex 24)}}"
KT_PORT="${KT_PORT:-8001}"

echo "==> OpenClaw KT installer — Droplet IP: ${DROPLET_IP} — Port: ${KT_PORT}"
echo "==> DROPLET_SECRET_KT (save this for Heroku KT app): ${DROPLET_SECRET_KT}"

# ────── Step 0 — Safety: detect QT, stop running KT services, never touch QT ──────
echo ""
echo "==> Step 0: Pre-flight conflict check"

# Stop any previous KT install before we rewrite files
if systemctl list-unit-files 2>/dev/null | grep -q "^openclaw-kt\.service"; then
  if systemctl is-active --quiet openclaw-kt.service; then
    echo "[INFO] openclaw-kt.service already running — stopping before reinstall"
    systemctl stop openclaw-kt.service 2>/dev/null || true
  fi
fi
if systemctl list-unit-files 2>/dev/null | grep -q "^openclaw-api-kt\.service"; then
  if systemctl is-active --quiet openclaw-api-kt.service; then
    echo "[INFO] openclaw-api-kt.service already running — stopping before reinstall"
    systemctl stop openclaw-api-kt.service 2>/dev/null || true
  fi
fi

# Detect existing QT install (informational only — never modified)
if [ ! -d /root/.openclaw-qt ]; then
  echo "[INFO] No existing QT installation detected — clean KT install"
else
  echo "[INFO] QT installation detected at /root/.openclaw-qt — will NOT be modified"
fi

# Hard list of QT paths the KT installer must never touch
QT_PROTECTED=(
  "/root/.openclaw-qt"
  "/root/openclaw-api"
  "/etc/systemd/system/openclaw-qt.service"
  "/etc/systemd/system/openclaw-api.service"
)
for path in "${QT_PROTECTED[@]}"; do
  if [ -e "$path" ]; then
    echo "[PROTECTED] $path — KT installer will skip this path"
  fi
done
echo ""

# ────── Step 1 — System (apt is idempotent — safe to run on existing QT host) ──────
apt update && apt upgrade -y
apt install -y git curl wget nano screen ufw \
    python3 python3-pip python3-venv build-essential \
    python3-dev libssl-dev libffi-dev jq mongodb-clients

# ────── Step 2 — Firewall (open KT port 8001 only — never touches 8000) ──────
ufw allow OpenSSH
ufw allow ${KT_PORT}/tcp
ufw --force enable

# ────── Step 3 — KT directory tree (always under /root/.openclaw-kt — never QT path) ──────
mkdir -p ~/.openclaw-kt/{openclaw/{core,api,llm},strategies,logs,data/{cache,history,ml_models}}
touch ~/.openclaw-kt/logs/engine.log
[ -f ~/.openclaw-kt/logs/signals.json ] || echo "[]" > ~/.openclaw-kt/logs/signals.json

# ────── Step 4 — Venv KT ──────
if [ ! -d ~/.openclaw-kt/.venv ]; then
  python3 -m venv ~/.openclaw-kt/.venv
fi
~/.openclaw-kt/.venv/bin/pip install --upgrade pip
~/.openclaw-kt/.venv/bin/pip install \
    pandas numpy scipy scikit-learn loguru python-dotenv \
    requests websocket-client aiohttp httpx schedule pytz pydantic motor pymongo

# ────── Step 5 — Kraken client + KT engine source ──────
cat > /tmp/write_kraken_client.py << 'PYEOF'
from pathlib import Path
content = '''"""Kraken connector — REST API (public + private with HMAC-SHA512 nonce signing)."""
import os, time, base64, hashlib, hmac, urllib.parse, logging
import requests

log = logging.getLogger("kraken")
KRAKEN_API_URL = os.environ.get("KRAKEN_API_URL", "https://api.kraken.com")

class KrakenClient:
    def __init__(self, api_key: str = "", private_key: str = ""):
        self.api_key = api_key or os.environ.get("KRAKEN_API_KEY", "")
        self.private_key = private_key or os.environ.get("KRAKEN_PRIVATE_KEY", "")
        self.base_url = KRAKEN_API_URL
        self._nonce_counter = 0

    def _next_nonce(self) -> str:
        self._nonce_counter += 1
        return str(int(time.time() * 1000) + self._nonce_counter)

    def _sign(self, urlpath: str, data: dict) -> str:
        postdata = urllib.parse.urlencode(data)
        encoded = (str(data["nonce"]) + postdata).encode()
        message = urlpath.encode() + hashlib.sha256(encoded).digest()
        mac = hmac.new(base64.b64decode(self.private_key), message, hashlib.sha512)
        return base64.b64encode(mac.digest()).decode()

    def public(self, endpoint: str, params=None):
        r = requests.get(f"{self.base_url}/0/public/{endpoint}", params=params or {}, timeout=20)
        r.raise_for_status()
        d = r.json()
        if d.get("error"): raise RuntimeError(f"Kraken: {d['error']}")
        return d.get("result", {})

    def private(self, endpoint: str, data=None):
        if not self.api_key or not self.private_key:
            raise RuntimeError("Kraken keys missing (KRAKEN_API_KEY / KRAKEN_PRIVATE_KEY)")
        urlpath = f"/0/private/{endpoint}"
        body = dict(data or {}); body["nonce"] = self._next_nonce()
        signature = self._sign(urlpath, body)
        headers = {"API-Key": self.api_key, "API-Sign": signature,
                   "Content-Type": "application/x-www-form-urlencoded"}
        r = requests.post(self.base_url + urlpath, data=urllib.parse.urlencode(body),
                          headers=headers, timeout=20)
        r.raise_for_status()
        d = r.json()
        if d.get("error"): raise RuntimeError(f"Kraken: {d['error']}")
        return d.get("result", {})
'''
Path("/root/.openclaw-kt/openclaw/api/kraken_client.py").write_text(content)
Path("/root/.openclaw-kt/openclaw/api/__init__.py").touch()
Path("/root/.openclaw-kt/openclaw/__init__.py").touch()
PYEOF
python3 /tmp/write_kraken_client.py

cat > /tmp/write_engine.py << 'PYEOF'
from pathlib import Path
content = '''"""OpenClaw KT Engine — main 24/7 crypto loop."""
import os, time, json, signal, sys, logging
from datetime import datetime, timezone
from pathlib import Path

LOG_FILE = Path("/root/.openclaw-kt/logs/engine.log")
SIGNALS_FILE = Path("/root/.openclaw-kt/logs/signals.json")
LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
if not SIGNALS_FILE.exists(): SIGNALS_FILE.write_text("[]")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    handlers=[logging.FileHandler(LOG_FILE), logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger("engine")
RUN = True

def _stop(*_):
    global RUN
    log.info("SIGTERM/SIGINT received, stopping...")
    RUN = False

signal.signal(signal.SIGTERM, _stop)
signal.signal(signal.SIGINT, _stop)

MAX_DAILY_LOSS = float(os.environ.get("MAX_DAILY_LOSS_USD", "500"))
TRADING_ENABLED = os.environ.get("TRADING_ENABLED", "false").lower() == "true"
STRATEGY = os.environ.get("STRATEGY_PRIMARY", "sma_cross")
PAIRS = os.environ.get("KT_PAIRS", "XBTUSD,ETHUSD,SOLUSD").split(",")

# Crypto trades 24/7 — no market open/close check
def main():
    log.info("KT engine started mode=%s exchange=Kraken pairs=%s strategy=%s trading=%s",
             os.environ.get("OPENCLAW_MODE", "sandbox"), PAIRS, STRATEGY, TRADING_ENABLED)
    try:
        from openclaw.api.kraken_client import KrakenClient
        kk = KrakenClient()
    except Exception as e:
        log.warning("Kraken client not available: %s", e)
        kk = None
    daily_pnl = 0.0
    while RUN:
        try:
            if daily_pnl <= -MAX_DAILY_LOSS:
                log.warning("daily loss limit reached (%s USD) - halting cycle", -MAX_DAILY_LOSS)
            else:
                log.info("cycle start - scanning %d pairs", len(PAIRS))
                if kk:
                    for p in PAIRS:
                        try:
                            t = kk.public("Ticker", {"pair": p.strip()})
                            for _, v in t.items():
                                last = float(v["c"][0]); o = float(v["o"])
                                chg = (last - o) / o * 100 if o else 0
                                log.info("%s last=%s 24h_change=%.2f%%", p.strip(), last, chg)
                                break
                        except Exception as ex:
                            log.warning("ticker %s failed: %s", p.strip(), ex)
                log.info("cycle complete - sleep 30s")
        except Exception as e:
            log.error("cycle error: %s", e)
        time.sleep(30)
    log.info("KT engine stopped")

if __name__ == "__main__":
    main()
'''
Path("/root/.openclaw-kt/openclaw/core/engine.py").write_text(content)
Path("/root/.openclaw-kt/openclaw/core/__init__.py").touch()
PYEOF
python3 /tmp/write_engine.py

# ────── Step 5b — LLM modules (KT-only, isolated from QT's /root/.openclaw-qt/openclaw/llm/) ──────
cat > /tmp/write_llm.py << 'PYEOF'
from pathlib import Path
LLM_DIR = Path("/root/.openclaw-kt/openclaw/llm")
LLM_DIR.mkdir(parents=True, exist_ok=True)

(LLM_DIR / "__init__.py").write_text(
    '"""OpenClaw KT LLM router — OpenRouter primary, LMStudio fallback."""\n'
    'from .router import LLMRouter\n'
)

(LLM_DIR / "router.py").write_text('''"""Unified LLM client used by the KT engine for signal scoring,
risk validation, sentiment, and summaries. Falls back to mocks if no key."""
import os, logging, requests
log = logging.getLogger("llm")

class LLMRouter:
    def __init__(self):
        self.provider = os.environ.get("LLM_PROVIDER", "openrouter").lower()
        self.openrouter_key = os.environ.get("OPENROUTER_API_KEY", "")
        self.openrouter_base = os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
        self.lmstudio_url = os.environ.get("LMSTUDIO_URL", "")
        self.referer = os.environ.get("HEROKU_APP_URL", "https://openclaw-kt.local")

    def _openrouter(self, model, messages, temperature=0.3, max_tokens=256):
        if not self.openrouter_key:
            return {"mocked": True, "content": f"[MOCK openrouter {model}] hold conf=0.5"}
        r = requests.post(
            f"{self.openrouter_base}/chat/completions",
            headers={"Authorization": f"Bearer {self.openrouter_key}",
                     "HTTP-Referer": self.referer,
                     "X-Title": "OpenClaw KT", "Content-Type": "application/json"},
            json={"model": model, "messages": messages,
                  "temperature": temperature, "max_tokens": max_tokens},
            timeout=60)
        r.raise_for_status()
        d = r.json()
        return {"mocked": False, "content": d["choices"][0]["message"]["content"],
                "usage": d.get("usage"), "model": d.get("model")}

    def _lmstudio(self, model, messages, temperature=0.3, max_tokens=256):
        if not self.lmstudio_url:
            return {"mocked": True, "content": f"[MOCK lmstudio {model}]"}
        try:
            r = requests.post(f"{self.lmstudio_url.rstrip('/')}/v1/chat/completions",
                json={"model": model, "messages": messages,
                      "temperature": temperature, "max_tokens": max_tokens}, timeout=60)
            r.raise_for_status()
            d = r.json()
            return {"mocked": False, "content": d["choices"][0]["message"]["content"]}
        except Exception as e:
            log.warning("lmstudio failed: %s", e)
            return {"mocked": True, "error": str(e), "content": ""}

    def query(self, model, messages, **kw):
        try:
            if self.provider == "lmstudio":
                return self._lmstudio(model, messages, **kw)
            return self._openrouter(model, messages, **kw)
        except Exception as e:
            log.warning("primary %s failed (%s) — trying fallback", self.provider, e)
            try:
                if self.provider == "lmstudio":
                    return self._openrouter(model, messages, **kw)
                return self._lmstudio(model, messages, **kw)
            except Exception as e2:
                log.error("both LLMs failed: %s / %s", e, e2)
                return {"mocked": True, "error": f"{e} / {e2}", "content": ""}

    def signal_score(self, pair, candles_summary):
        m = os.environ.get("LLM_MODEL_SIGNAL", "openai/gpt-4o-mini")
        return self.query(m, [
            {"role": "system", "content": "You are a quant assistant. Output BUY|SELL|HOLD with a confidence 0..1."},
            {"role": "user", "content": f"Pair {pair} recent: {candles_summary}"},
        ])
''')
PYEOF
python3 /tmp/write_llm.py

# ────── Step 6 — config.env (KT — Crypto/USD) ──────
if [ ! -f ~/.openclaw-kt/config.env ]; then
cat > ~/.openclaw-kt/config.env << 'EOF'
BOT_ID=kt
API_PORT=8001
OPENCLAW_MODE=sandbox
CURRENCY=USD
EXCHANGE=Kraken
KRAKEN_API_KEY=VOTRE_KRAKEN_API_KEY
KRAKEN_PRIVATE_KEY=VOTRE_KRAKEN_PRIVATE_KEY_BASE64
KRAKEN_API_URL=https://api.kraken.com
TRADING_ENABLED=false
KT_PAIRS=XBTUSD,ETHUSD,SOLUSD,ADAUSD
BASE_QUOTE=USD
MAX_POSITION_SIZE_USD=5000
MAX_DAILY_LOSS_USD=500
MAX_OPEN_POSITIONS=10
STOP_LOSS_PERCENT=3.0
TAKE_PROFIT_PERCENT=6.0
MAX_ORDER_VALUE_USD=10000
RISK_PER_TRADE_PERCENT=1.0
TIMEZONE=UTC
STRATEGY_PRIMARY=sma_cross
SIGNAL_THRESHOLD=0.65
LOOKBACK_PERIOD=20
SMA_FAST=9
SMA_SLOW=21
RSI_PERIOD=14
RSI_OVERSOLD=30
RSI_OVERBOUGHT=70
SCANNER_QUOTE=USD
SCANNER_MIN_VOLUME_USD=1000000
LLM_PROVIDER=openrouter
LLM_MODEL_SIGNAL=openai/gpt-4o-mini
LLM_MODEL_RISK=openai/gpt-4o-mini
LLM_MODEL_SENTIMENT=openai/gpt-4o-mini
LLM_MODEL_SUMMARY=openai/gpt-4o-mini
OPENROUTER_API_KEY=sk-or-VOTRE_CLE_ICI
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
LMSTUDIO_URL=http://VOTRE_LMSTUDIO_IP:1234
EOF
chmod 600 ~/.openclaw-kt/config.env
fi

# ────── Step 7 — FastAPI backend (port 8001, isolated venv at /root/openclaw-api-kt) ──────
mkdir -p /root/openclaw-api-kt
if [ ! -d /root/openclaw-api-kt/.venv ]; then
  python3 -m venv /root/openclaw-api-kt/.venv
fi
/root/openclaw-api-kt/.venv/bin/pip install --upgrade pip
/root/openclaw-api-kt/.venv/bin/pip install fastapi 'uvicorn[standard]' python-dotenv websockets psutil pydantic httpx requests motor pymongo PyJWT bcrypt

# Copy main.py from repo (must be next to installer in deliverables/droplet/main.py)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$SCRIPT_DIR/droplet/main.py" ]; then
  cp "$SCRIPT_DIR/droplet/main.py" /root/openclaw-api-kt/main.py
elif [ -f "$SCRIPT_DIR/main.py" ]; then
  cp "$SCRIPT_DIR/main.py" /root/openclaw-api-kt/main.py
else
  echo "[WARN] droplet/main.py not found next to installer — please scp it to /root/openclaw-api-kt/main.py"
fi

# ────── Step 8 — systemd (KT-only — never overwrites openclaw-qt.service or openclaw-api.service) ──────
cat > /etc/systemd/system/openclaw-kt.service << 'EOF'
[Unit]
Description=OpenClaw KT - Kraken Crypto Bot (24/7)
After=network.target

[Service]
User=root
WorkingDirectory=/root/.openclaw-kt
ExecStart=/root/.openclaw-kt/.venv/bin/python3 -u openclaw/core/engine.py
Restart=always
RestartSec=10
EnvironmentFile=/root/.openclaw-kt/config.env
Environment=PYTHONUNBUFFERED=1
Environment=PYTHONPATH=/root/.openclaw-kt

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/openclaw-api-kt.service << EOF
[Unit]
Description=OpenClaw KT FastAPI Backend (port ${KT_PORT})
After=network.target

[Service]
User=root
WorkingDirectory=/root/openclaw-api-kt
ExecStart=/root/openclaw-api-kt/.venv/bin/uvicorn main:app --host 0.0.0.0 --port ${KT_PORT}
Restart=always
RestartSec=10
Environment=PYTHONUNBUFFERED=1
Environment=DROPLET_SECRET_KT=${DROPLET_SECRET_KT}
Environment=API_PORT=${KT_PORT}
Environment=BOT_ID=kt
EnvironmentFile=/root/.openclaw-kt/config.env

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable openclaw-api-kt.service
systemctl restart openclaw-api-kt.service || true
systemctl enable openclaw-kt.service

# ────── Step 9 — Aliases & help (oc-kt-* prefix, appended to ~/.bashrc — never overwritten) ──────
if ! grep -q "## OpenClaw KT ##" ~/.bashrc 2>/dev/null; then
cat >> ~/.bashrc << EOF

## OpenClaw KT ##
alias oc-kt-status='systemctl status openclaw-kt openclaw-api-kt'
alias oc-kt-logs='journalctl -u openclaw-kt -f'
alias oc-kt-logs-api='journalctl -u openclaw-api-kt -f'
alias oc-kt-restart='systemctl restart openclaw-kt'
alias oc-kt-restart-api='systemctl restart openclaw-api-kt'
alias oc-kt-config='nano /root/.openclaw-kt/config.env'
alias oc-kt-help='cat /root/openclaw-kt-help.txt'
EOF
fi

cat > /root/openclaw-kt-help.txt << EOF
=== OpenClaw KT — Commandes utiles ===

STATUS         : oc-kt-status
LOGS BOT       : oc-kt-logs
LOGS API       : oc-kt-logs-api
RESTART BOT    : oc-kt-restart
RESTART API    : oc-kt-restart-api
CONFIG         : oc-kt-config
API DOCS       : http://${DROPLET_IP}:${KT_PORT}/docs

KRAKEN KEYS :
  oc-kt-config
  => KRAKEN_API_KEY=...
  => KRAKEN_PRIVATE_KEY=...
  systemctl restart openclaw-kt openclaw-api-kt

OPENROUTER :
  => OPENROUTER_API_KEY=sk-or-...
  => LLM_PROVIDER=openrouter

LMSTUDIO :
  => LMSTUDIO_URL=http://IP:1234
  => LLM_PROVIDER=lmstudio

DROPLET_SECRET_KT (pour Heroku KT) : ${DROPLET_SECRET_KT}
EOF

# ────── Step 10 — Summary ──────
cat << EOF

==============================================
OpenClaw KT installed on \$(hostname) (${DROPLET_IP})

API Backend   : http://${DROPLET_IP}:${KT_PORT}/docs
Healthcheck   : curl http://${DROPLET_IP}:${KT_PORT}/health
Bot KT        : systemctl status openclaw-kt
API KT        : systemctl status openclaw-api-kt

Files installed (all KT — none overlap QT):
  /root/.openclaw-kt/                     (bot home + venv + engine + LLM)
  /root/openclaw-api-kt/                  (FastAPI + venv on port ${KT_PORT})
  /etc/systemd/system/openclaw-kt.service
  /etc/systemd/system/openclaw-api-kt.service

Next steps:
  1. Configure Kraken keys :  oc-kt-config
  2. (optional) Set OPENROUTER_API_KEY for LLM-assisted signals
  3. Deploy Heroku KT and set:
       DROPLET_URL=http://${DROPLET_IP}:${KT_PORT}
       DROPLET_SECRET_KT=${DROPLET_SECRET_KT}

Heroku env vars required:
  DROPLET_URL, DROPLET_SECRET_KT, NEXTAUTH_SECRET, DASHBOARD_PASSWORD
  DROPLET_HOST, DROPLET_USER, DROPLET_SSH_PASSWORD (for remote control)
  HEROKU_APP_URL, OPENROUTER_API_KEY, OPENROUTER_BASE_URL,
  LMSTUDIO_URL, LLM_PROVIDER

Starting bot :
  systemctl start openclaw-kt
==============================================
EOF
