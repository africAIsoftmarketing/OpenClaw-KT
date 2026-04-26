# OpenClaw KT — Deliverables

Two-tier deployment: **Heroku middleware** (Next.js) + **Droplet backend** (FastAPI) for 24/7 Kraken crypto trading.

| Component | Stack | Port | Folder | systemd services |
|---|---|---|---|---|
| Bot engine | Python 3 + Kraken REST | — | `~/.openclaw-kt/` | `openclaw-kt` |
| API backend | FastAPI + uvicorn | **8001** | `~/openclaw-kt-api/` | `openclaw-kt-api` |
| Dashboard | Next.js on Heroku | 443 | (Heroku app) | — |

## Folder layout
```
deliverables/
├── droplet/                    # FastAPI backend (port 8001)
│   ├── main.py
│   └── requirements.txt
├── heroku/                     # Next.js dashboard middleware
│   ├── server.js               # WS proxy /api/logs/kt/stream
│   ├── app/api/{auth,bots/kt,config/kt,logs/kt,...}/route.js
│   └── app/{login,config,logs,signals,models,backtest}/page.jsx
├── install-droplet-linux-kt.sh    # OpenClaw KT installer
└── README.md
```

## Quick start
```bash
# 1. On the droplet, as root
scp install-droplet-linux-kt.sh droplet/main.py root@<DROPLET_IP>:/root/deliverables/
ssh root@<DROPLET_IP> "cd /root/deliverables && bash install-droplet-linux-kt.sh"
# Save the printed DROPLET_SECRET → use it in Heroku Config Vars

# 2. Configure Kraken keys on the droplet
ssh root@<DROPLET_IP> "kt-config"
# Set KRAKEN_API_KEY and KRAKEN_PRIVATE_KEY

# 3. Start the bot
ssh root@<DROPLET_IP> "systemctl start openclaw-kt"

# 4. Deploy Heroku (this repo)
git push heroku main
heroku config:set DROPLET_URL=http://<DROPLET_IP>:8001 DROPLET_SECRET=<saved>
```

## Heroku Config Vars
| Variable | Value | Purpose |
|---|---|---|
| `DASHBOARD_PASSWORD` | strong password | Login to the KT dashboard |
| `NEXTAUTH_SECRET` | `$(openssl rand -hex 32)` | JWT signing on Heroku |
| `DROPLET_URL` | `http://<IP>:8001` | KT backend URL |
| `DROPLET_SECRET` | from installer output | Header `X-OpenClaw-Secret` |
| `DROPLET_HOST` | `<IP>` | for SSH remote control |
| `DROPLET_USER` | `root` | for SSH remote control |
| `DROPLET_SSH_PASSWORD` | root password | for systemctl start/stop/restart from UI |
| `HEROKU_APP_URL` | `https://<your-app>.herokuapp.com` | OpenRouter `HTTP-Referer` |
| `OPENROUTER_API_KEY` | `sk-or-...` | LLM (optional) |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | LLM (optional) |
| `LLM_PROVIDER` | `openrouter` or `lmstudio` | LLM (optional) |
| `LMSTUDIO_URL` | local LMStudio URL | LLM (optional) |

> **Kraken keys (`KRAKEN_API_KEY`, `KRAKEN_PRIVATE_KEY`) live ONLY on the droplet** — set them via `kt-config` or in the dashboard **Config → KT → Broker** tab. They are never sent to Heroku.

## Useful droplet aliases (created by installer)
```
kt-status         # systemctl status of bot + api
kt-logs-bot       # journalctl -u openclaw-kt -f
kt-logs-api       # journalctl -u openclaw-kt-api -f
kt-restart-bot    # systemctl restart openclaw-kt
kt-restart-api    # systemctl restart openclaw-kt-api
kt-config         # nano /root/.openclaw-kt/config.env
kt-help           # cat /root/openclaw-kt-help.txt
```
