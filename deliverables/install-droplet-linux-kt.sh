#!/usr/bin/env bash
# ============================================================
# OpenClaw KT — Ubuntu 24.04 clean install
# Installs: system deps, firewall (8001/tcp), KT bot, FastAPI backend (:8001),
# systemd services. Designed to COHABIT with an existing OpenClaw QT install
# (different folder ~/.openclaw-kt, different services openclaw-kt*, different
# port 8001 vs 8000 for QT).
#
# Run as root on a Droplet (fresh OR already hosting QT):
#   bash install-droplet-linux-kt.sh
# ============================================================
set -Eeuo pipefail
trap 'echo "[FAIL] line $LINENO: $BASH_COMMAND"' ERR

DROPLET_IP="$(hostname -I | awk '{print $1}')"
DROPLET_SECRET="${DROPLET_SECRET:-$(openssl rand -hex 24)}"
KT_PORT="${KT_PORT:-8001}"

echo "==> OpenClaw KT installer — Droplet IP: $DROPLET_IP — Port: ${KT_PORT}"
echo "==> DROPLET_SECRET (save this for Heroku): ${DROPLET_SECRET}"

# ────── Step 1 — System ──────
apt update && apt upgrade -y
apt install -y git curl wget nano screen ufw \
    python3 python3-pip python3-venv build-essential \
    python3-dev libssl-dev libffi-dev jq mongodb-clients

# ────── Step 2 — Firewall (open KT port WITHOUT touching QT's 8000) ──────
ufw allow OpenSSH
ufw allow ${KT_PORT}/tcp
ufw --force enable

# ────── Step 3 — KT directory tree ──────
mkdir -p ~/.openclaw-kt/{openclaw/{core,api},strategies,logs,data/{cache,history,ml_models}}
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

# ────── Step 6 — config.env (KT — Crypto/USD) ──────
if [ ! -f ~/.openclaw-kt/config.env ]; then
cat > ~/.openclaw-kt/config.env << 'EOF'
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

# ────── Step 7 — FastAPI backend (port 8001) ──────
mkdir -p ~/openclaw-kt-api
if [ ! -d ~/openclaw-kt-api/.venv ]; then
  python3 -m venv ~/openclaw-kt-api/.venv
fi
~/openclaw-kt-api/.venv/bin/pip install --upgrade pip
~/openclaw-kt-api/.venv/bin/pip install fastapi 'uvicorn[standard]' python-dotenv websockets psutil pydantic httpx requests motor pymongo PyJWT bcrypt

# Copy main.py from repo (must be next to installer in deliverables/droplet/main.py)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$SCRIPT_DIR/droplet/main.py" ]; then
  cp "$SCRIPT_DIR/droplet/main.py" ~/openclaw-kt-api/main.py
elif [ -f "$SCRIPT_DIR/main.py" ]; then
  cp "$SCRIPT_DIR/main.py" ~/openclaw-kt-api/main.py
else
  echo "[WARN] droplet/main.py not found next to installer — please scp it to /root/openclaw-kt-api/main.py"
fi

# ────── Step 8 — systemd (KT-only, doesn't touch openclaw-qt / openclaw-api) ──────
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

cat > /etc/systemd/system/openclaw-kt-api.service << EOF
[Unit]
Description=OpenClaw KT FastAPI Backend (port ${KT_PORT})
After=network.target

[Service]
User=root
WorkingDirectory=/root/openclaw-kt-api
ExecStart=/root/openclaw-kt-api/.venv/bin/uvicorn main:app --host 0.0.0.0 --port ${KT_PORT}
Restart=always
RestartSec=10
Environment=PYTHONUNBUFFERED=1
Environment=DROPLET_SECRET=${DROPLET_SECRET}
EnvironmentFile=/root/.openclaw-kt/config.env

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable openclaw-kt-api.service
systemctl restart openclaw-kt-api.service || true
systemctl enable openclaw-kt.service

# ────── Step 9 — Aliases & help (KT-prefixed, won't conflict with QT) ──────
# Append only if not already present
if ! grep -q "## OpenClaw KT ##" ~/.bashrc 2>/dev/null; then
cat >> ~/.bashrc << EOF

## OpenClaw KT ##
alias kt-status='systemctl status openclaw-kt openclaw-kt-api'
alias kt-logs-bot='journalctl -u openclaw-kt -f'
alias kt-logs-api='journalctl -u openclaw-kt-api -f'
alias kt-restart-bot='systemctl restart openclaw-kt'
alias kt-restart-api='systemctl restart openclaw-kt-api'
alias kt-config='nano /root/.openclaw-kt/config.env'
alias kt-help='cat /root/openclaw-kt-help.txt'
EOF
fi

cat > /root/openclaw-kt-help.txt << EOF
=== OpenClaw KT — Commandes utiles ===

STATUS         : kt-status
LOGS BOT       : kt-logs-bot
LOGS API       : kt-logs-api
RESTART BOT    : kt-restart-bot
RESTART API    : kt-restart-api
CONFIG         : kt-config
API DOCS       : http://${DROPLET_IP}:${KT_PORT}/docs

KRAKEN KEYS :
  kt-config
  => KRAKEN_API_KEY=...
  => KRAKEN_PRIVATE_KEY=...
  systemctl restart openclaw-kt openclaw-kt-api

OPENROUTER :
  => OPENROUTER_API_KEY=sk-or-...
  => LLM_PROVIDER=openrouter

LMSTUDIO :
  => LMSTUDIO_URL=http://IP:1234
  => LLM_PROVIDER=lmstudio

DROPLET_SECRET (pour Heroku KT) : ${DROPLET_SECRET}

╔════════════════════════════════════════════╗
║ KT cohabitate avec QT sur la même droplet ║
║   QT  : port 8000 — ~/.openclaw-qt/        ║
║   KT  : port ${KT_PORT} — ~/.openclaw-kt/        ║
╚════════════════════════════════════════════╝
EOF

# ────── Step 10 — Summary ──────
cat << EOF

==============================================
OpenClaw KT installed on \$(hostname) (${DROPLET_IP})

API Backend   : http://${DROPLET_IP}:${KT_PORT}/docs
Bot KT        : systemctl status openclaw-kt
Cohabitation  : QT (8000) and KT (${KT_PORT}) can run side-by-side.

Next steps:
  1. Configure Kraken keys :  kt-config
  2. (optional) Set OPENROUTER_API_KEY for LLM-assisted signals
  3. Deploy Heroku KT and set:
       DROPLET_URL=http://${DROPLET_IP}:${KT_PORT}
       DROPLET_SECRET=${DROPLET_SECRET}

Heroku KT env vars required:
  DROPLET_URL, DROPLET_SECRET, NEXTAUTH_SECRET, DASHBOARD_PASSWORD
  DROPLET_HOST, DROPLET_USER, DROPLET_SSH_PASSWORD (for remote control)
  HEROKU_APP_URL, OPENROUTER_API_KEY, OPENROUTER_BASE_URL,
  LMSTUDIO_URL, LLM_PROVIDER

Starting bot :
  systemctl start openclaw-kt
==============================================
EOF
