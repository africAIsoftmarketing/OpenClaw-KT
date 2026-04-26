#!/usr/bin/env bash
# ============================================================
# OpenClaw QT — Ubuntu 24.04 clean install
# Installs: system deps, firewall, QT bot, FastAPI backend, systemd services
# Run as root on a fresh Droplet:  bash install-droplet-linux.sh
# ============================================================
set -Eeuo pipefail
trap 'echo "[FAIL] line $LINENO: $BASH_COMMAND"' ERR

DROPLET_IP="$(hostname -I | awk '{print $1}')"
DROPLET_SECRET="${DROPLET_SECRET:-$(openssl rand -hex 24)}"

echo "==> OpenClaw QT installer — Droplet IP: $DROPLET_IP"
echo "==> DROPLET_SECRET (save this for Heroku): $DROPLET_SECRET"

# ────── Step 1 — System ──────
apt update && apt upgrade -y
apt install -y git curl wget nano screen ufw \
    python3 python3-pip python3-venv build-essential \
    python3-dev libssl-dev libffi-dev jq

# ────── Step 2 — Firewall ──────
ufw allow OpenSSH
ufw allow 8000/tcp
ufw --force enable

# ────── Step 3 — QT dir tree ──────
mkdir -p ~/.openclaw-qt/{openclaw/{core,api},nemoclaw/plugins,soul,logs,data/{cache,history,ml_models}}
touch ~/.openclaw-qt/logs/engine.log
[ -f ~/.openclaw-qt/logs/signals.json ] || echo "[]" > ~/.openclaw-qt/logs/signals.json

# ────── Step 4 — Venv QT ──────
if [ ! -d ~/.openclaw-qt/.venv ]; then
  python3 -m venv ~/.openclaw-qt/.venv
fi
~/.openclaw-qt/.venv/bin/pip install --upgrade pip
~/.openclaw-qt/.venv/bin/pip install \
    pandas numpy scipy scikit-learn xgboost loguru python-dotenv \
    requests websocket-client aiohttp pyzmq schedule pytz pydantic

# ────── Step 5 — Source files ──────
cat > /tmp/write_soul.py << 'PYEOF'
from pathlib import Path
content = '''"""OpenClaw Soul — TSX/CAD contraintes."""
SOUL_CONSTRAINTS = {
    "currency": "CAD",
    "exchanges": ["TSX", "TSXV", "NEO"],
    "market_hours_est": {"open": "09:30", "close": "16:00"},
    "trading_days": ["Mon", "Tue", "Wed", "Thu", "Fri"],
    "max_daily_loss_cad": 500.0,
    "risk_per_trade_pct": 1.0,
}

def is_market_open(now_est):
    if now_est.weekday() >= 5: return False
    t = now_est.strftime("%H:%M")
    return "09:30" <= t <= "16:00"
'''
Path("/root/.openclaw-qt/soul/soul.py").write_text(content)
Path("/root/.openclaw-qt/soul/__init__.py").touch()
PYEOF
python3 /tmp/write_soul.py

cat > /tmp/write_qc.py << 'PYEOF'
from pathlib import Path
content = '''"""Questrade connector — OAuth2 refresh token."""
import os, json, time, logging
from pathlib import Path
import requests

log = logging.getLogger("questrade")
TOKEN_FILE = Path("/root/.openclaw-qt/data/.questrade_token")

class QuestradeClient:
    def __init__(self, refresh_token: str, mode: str = "sandbox"):
        self.refresh_token = refresh_token
        self.mode = mode
        self.api_server = None
        self.access_token = None
        self._load_token()

    def _login_url(self):
        host = "practicelogin.questrade.com" if self.mode == "sandbox" else "login.questrade.com"
        return f"https://{host}/oauth2/token"

    def _load_token(self):
        if TOKEN_FILE.exists():
            try:
                data = json.loads(TOKEN_FILE.read_text())
                if time.time() < data.get("expires_at", 0) - 60:
                    self.api_server = data["api_server"]
                    self.access_token = data["access_token"]
                    return
            except Exception:
                pass
        self._refresh()

    def _refresh(self, attempt=0):
        try:
            r = requests.get(self._login_url(), params={"grant_type": "refresh_token", "refresh_token": self.refresh_token}, timeout=15)
            r.raise_for_status()
            d = r.json()
            self.refresh_token = d["refresh_token"]
            self.access_token = d["access_token"]
            self.api_server = d["api_server"]
            TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
            TOKEN_FILE.write_text(json.dumps({
                "refresh_token": self.refresh_token,
                "access_token": self.access_token,
                "api_server": self.api_server,
                "expires_at": time.time() + d.get("expires_in", 1800),
            }))
        except Exception as e:
            if attempt < 2:
                time.sleep(2 ** attempt)
                return self._refresh(attempt + 1)
            raise

    def _get(self, path, params=None):
        if not self.api_server: self._refresh()
        headers = {"Authorization": f"Bearer {self.access_token}"}
        r = requests.get(f"{self.api_server}v1{path}", headers=headers, params=params or {}, timeout=15)
        if r.status_code == 401:
            self._refresh()
            headers = {"Authorization": f"Bearer {self.access_token}"}
            r = requests.get(f"{self.api_server}v1{path}", headers=headers, params=params or {}, timeout=15)
        r.raise_for_status()
        return r.json()

    def get_balance(self, account_id):
        return self._get(f"/accounts/{account_id}/balances")

    def search_symbol(self, prefix):
        data = self._get("/symbols/search", {"prefix": prefix})
        return [s for s in data.get("symbols", []) if s.get("listingExchange") in ("TSX", "TSXV", "NEO") and s.get("currency") == "CAD"]

    def get_candles(self, symbol_id, start_iso, end_iso, interval="OneHour"):
        return self._get(f"/markets/candles/{symbol_id}", {"startTime": start_iso, "endTime": end_iso, "interval": interval})

    def place_order(self, account_id, symbol_id, action, qty, order_type="Market", limit_price=None):
        headers = {"Authorization": f"Bearer {self.access_token}", "Content-Type": "application/json"}
        body = {"accountNumber": account_id, "symbolId": symbol_id, "quantity": qty,
                "action": action, "orderType": order_type, "timeInForce": "Day"}
        if limit_price: body["limitPrice"] = limit_price
        r = requests.post(f"{self.api_server}v1/accounts/{account_id}/orders", headers=headers, json=body, timeout=15)
        r.raise_for_status()
        return r.json()
'''
Path("/root/.openclaw-qt/openclaw/api/questrade_client.py").write_text(content)
Path("/root/.openclaw-qt/openclaw/api/__init__.py").touch()
Path("/root/.openclaw-qt/openclaw/__init__.py").touch()
PYEOF
python3 /tmp/write_qc.py

cat > /tmp/write_engine.py << 'PYEOF'
from pathlib import Path
content = '''"""OpenClaw QT Engine — main loop."""
import os, time, json, signal, sys, logging
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

LOG_FILE = Path("/root/.openclaw-qt/logs/engine.log")
SIGNALS_FILE = Path("/root/.openclaw-qt/logs/signals.json")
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

MAX_DAILY_LOSS = float(os.environ.get("MAX_DAILY_LOSS_CAD", "500"))
MARKET_OPEN = os.environ.get("MARKET_OPEN", "09:30")
MARKET_CLOSE = os.environ.get("MARKET_CLOSE", "16:00")
TZ = os.environ.get("TIMEZONE", "America/Toronto")
daily_pnl = 0.0

def is_market_open():
    now = datetime.now(ZoneInfo(TZ))
    if now.weekday() >= 5: return False
    return MARKET_OPEN <= now.strftime("%H:%M") <= MARKET_CLOSE

def main():
    log.info("engine started mode=%s currency=%s exchange=%s",
             os.environ.get("OPENCLAW_MODE"), os.environ.get("CURRENCY"), os.environ.get("EXCHANGE"))
    try:
        from nemoclaw.plugins.nemo_strategy import NemoStrategy
        strat = NemoStrategy()
    except Exception as e:
        log.warning("NemoStrategy not available: %s", e)
        strat = None

    while RUN:
        try:
            if not is_market_open():
                log.info("market closed - sleeping 30s")
            elif daily_pnl <= -MAX_DAILY_LOSS:
                log.warning("daily loss limit reached - halting")
            else:
                log.info("cycle start")
                if strat and hasattr(strat, "run_once"):
                    strat.run_once()
                log.info("cycle complete")
        except Exception as e:
            log.error("cycle error: %s", e)
        time.sleep(30)
    log.info("engine stopped")

if __name__ == "__main__":
    main()
'''
Path("/root/.openclaw-qt/openclaw/core/engine.py").write_text(content)
Path("/root/.openclaw-qt/openclaw/core/__init__.py").touch()
PYEOF
python3 /tmp/write_engine.py

# nemo_strategy — patch existing or stub
cat > /tmp/write_nemo.py << 'PYEOF'
from pathlib import Path
NEMO_SRC = Path("/root/nemo_strategy.py")
NEMO_DST = Path("/root/.openclaw-qt/nemoclaw/plugins/nemo_strategy.py")
NEMO_DST.parent.mkdir(parents=True, exist_ok=True)
Path("/root/.openclaw-qt/nemoclaw/__init__.py").touch()
Path("/root/.openclaw-qt/nemoclaw/plugins/__init__.py").touch()

if NEMO_SRC.exists():
    src = NEMO_SRC.read_text()
    src = src.replace('resample("4H")', 'resample("4h")').replace("resample('4H')", "resample('4h')")
    if "datetime.timezone.utc" not in src:
        src = src.replace("import datetime", "import datetime\\nfrom datetime import timezone")
    src = src.replace(".argmin()", ".values.argmin()").replace(".argmax()", ".values.argmax()")
    # crude but safe-enough patch; dedup accidental .values.values
    src = src.replace(".values.values.argmin()", ".values.argmin()").replace(".values.values.argmax()", ".values.argmax()")
    NEMO_DST.write_text(src)
    print("[NEMO] imported & patched from /root/nemo_strategy.py")
else:
    NEMO_DST.write_text('''"""NemoStrategy stub — drop your real /root/nemo_strategy.py then restart openclaw-qt."""
import logging
log = logging.getLogger("nemo")

class NemoStrategy:
    def __init__(self):
        log.warning("[NEMO] Uploadez nemo_strategy.py dans /root/ puis systemctl restart openclaw-qt")
    def run_once(self):
        log.info("[NEMO] stub cycle - no strategy loaded")
''')
    print("[NEMO] stub written")
PYEOF
python3 /tmp/write_nemo.py

# ────── Step 6 — config.env ──────
if [ ! -f ~/.openclaw-qt/config.env ]; then
cat > ~/.openclaw-qt/config.env << 'EOF'
OPENCLAW_MODE=sandbox
CURRENCY=CAD
EXCHANGE=TSX,TSXV
QUESTRADE_REFRESH_TOKEN=VOTRE_REFRESH_TOKEN_ICI
ACCOUNT_ID=VOTRE_ACCOUNT_ID_ICI
ACCOUNT_TYPE=margin
MAX_POSITION_SIZE_CAD=5000
MAX_DAILY_LOSS_CAD=500
MAX_OPEN_POSITIONS=10
STOP_LOSS_PERCENT=3.0
TAKE_PROFIT_PERCENT=6.0
MAX_ORDER_VALUE_CAD=10000
RISK_PER_TRADE_PERCENT=1.0
MARKET_OPEN=09:30
MARKET_CLOSE=16:00
TIMEZONE=America/Toronto
STRATEGY_PRIMARY=smc_multitf
SIGNAL_THRESHOLD=0.65
LOOKBACK_PERIOD=20
LLM_PROVIDER=openrouter
LLM_MODEL_SIGNAL=openai/gpt-4o-mini
LLM_MODEL_RISK=openai/gpt-4o-mini
LLM_MODEL_SENTIMENT=openai/gpt-4o-mini
LLM_MODEL_SUMMARY=openai/gpt-4o-mini
OPENROUTER_API_KEY=sk-or-VOTRE_CLE_ICI
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
LMSTUDIO_URL=http://VOTRE_LMSTUDIO_IP:1234
EOF
chmod 600 ~/.openclaw-qt/config.env
fi

# ────── Step 7 — FastAPI ──────
mkdir -p ~/openclaw-api
if [ ! -d ~/openclaw-api/.venv ]; then
  python3 -m venv ~/openclaw-api/.venv
fi
~/openclaw-api/.venv/bin/pip install --upgrade pip
~/openclaw-api/.venv/bin/pip install fastapi 'uvicorn[standard]' python-dotenv websockets psutil pydantic

# main.py — copy from repo (same dir as installer)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$SCRIPT_DIR/droplet/main.py" ]; then
  cp "$SCRIPT_DIR/droplet/main.py" ~/openclaw-api/main.py
elif [ -f "$SCRIPT_DIR/main.py" ]; then
  cp "$SCRIPT_DIR/main.py" ~/openclaw-api/main.py
else
  echo "[WARN] droplet/main.py not found next to installer — please scp it to /root/openclaw-api/main.py"
fi

# ────── Step 8 — systemd ──────
cat > /etc/systemd/system/openclaw-qt.service << 'EOF'
[Unit]
Description=OpenClaw QT - Questrade Bot
After=network.target

[Service]
User=root
WorkingDirectory=/root/.openclaw-qt
ExecStart=/root/.openclaw-qt/.venv/bin/python3 -u openclaw/core/engine.py
Restart=always
RestartSec=10
EnvironmentFile=/root/.openclaw-qt/config.env
Environment=PYTHONUNBUFFERED=1
Environment=PYTHONPATH=/root/.openclaw-qt

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/openclaw-api.service << EOF
[Unit]
Description=OpenClaw FastAPI Backend
After=network.target

[Service]
User=root
WorkingDirectory=/root/openclaw-api
ExecStart=/root/openclaw-api/.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
Restart=always
RestartSec=10
Environment=PYTHONUNBUFFERED=1
Environment=DROPLET_SECRET=${DROPLET_SECRET}

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable openclaw-api.service
systemctl restart openclaw-api.service || true
systemctl enable openclaw-qt.service

# ────── Step 9 — Aliases & help ──────
cat >> ~/.bashrc << 'EOF'

# ── OpenClaw ──
alias oc-status='systemctl status openclaw-qt openclaw-api'
alias oc-logs-qt='journalctl -u openclaw-qt -f'
alias oc-logs-api='journalctl -u openclaw-api -f'
alias oc-restart-qt='systemctl restart openclaw-qt'
alias oc-restart-api='systemctl restart openclaw-api'
alias oc-config='nano /root/.openclaw-qt/config.env'
alias oc-help='cat /root/openclaw-help.txt'
EOF

cat > /root/openclaw-help.txt << EOF
=== OpenClaw QT — Commandes utiles ===

STATUS      : oc-status
LOGS QT     : oc-logs-qt
LOGS API    : oc-logs-api
RESTART QT  : oc-restart-qt
RESTART API : oc-restart-api
CONFIG      : oc-config
API DOCS    : http://${DROPLET_IP}:8000/docs

UPLOAD nemo : scp nemo_strategy.py root@${DROPLET_IP}:/root/
              systemctl restart openclaw-qt

QUESTRADE TOKEN :
  nano /root/.openclaw-qt/config.env
  => QUESTRADE_REFRESH_TOKEN=votre_token
  => ACCOUNT_ID=votre_account_id
  systemctl restart openclaw-qt

OPENROUTER :
  => OPENROUTER_API_KEY=sk-or-...
  => LLM_PROVIDER=openrouter

LMSTUDIO :
  => LMSTUDIO_URL=http://IP:1234
  => LLM_PROVIDER=lmstudio

DROPLET_SECRET (pour Heroku) : ${DROPLET_SECRET}
EOF

# ────── Step 10 — Summary ──────
cat << EOF

==============================================
OpenClaw QT installed on $(hostname) (${DROPLET_IP})

API Backend  : http://${DROPLET_IP}:8000/docs
Bot QT       : systemctl status openclaw-qt

Next steps:
  1. Configure Questrade :  oc-config
  2. Upload nemo_strategy.py : scp nemo_strategy.py root@${DROPLET_IP}:/root/
  3. Choose LLM provider in config.env (openrouter or lmstudio)
  4. Deploy Heroku and set DROPLET_URL=http://${DROPLET_IP}:8000
     and DROPLET_SECRET=${DROPLET_SECRET}

Heroku env vars required:
  DROPLET_URL, DROPLET_SECRET, OPENROUTER_API_KEY,
  LMSTUDIO_URL, LLM_PROVIDER, NEXTAUTH_SECRET, DASHBOARD_PASSWORD
==============================================
EOF
