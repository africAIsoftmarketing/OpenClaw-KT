# OpenClaw — Deliverables

Two-tier deployment: **Heroku middleware** (Next.js) + **Droplet backend** (FastAPI).
The platform supports two independent bots that can run side-by-side on the same droplet:

| Edition | Exchange    | Currency | Port | Folder              | systemd services                          | Installer                          |
|---------|-------------|----------|------|---------------------|-------------------------------------------|------------------------------------|
| **QT**  | Questrade   | CAD      | 8000 | `~/.openclaw-qt/`   | `openclaw-qt`, `openclaw-api`             | `install-droplet-linux-qt.sh`      |
| **KT**  | Kraken      | USD      | 8001 | `~/.openclaw-kt/`   | `openclaw-kt`, `openclaw-kt-api`          | `install-droplet-linux-kt.sh`      |

## Folder layout
```
deliverables/
├── droplet/                       # FastAPI backend (KT-flavored, port 8001)
│   └── main.py
├── heroku/                        # Next.js frontend middleware (KT routes)
│   ├── server.js                  # WS proxy /api/logs/kt/stream
│   ├── app/api/{auth,bots/kt,config/kt,logs/kt,...}/route.js
│   └── app/{login,config,logs,signals,models,backtest}/page.jsx
├── install-droplet-linux-qt.sh    # OpenClaw QT installer (Questrade/CAD)
└── install-droplet-linux-kt.sh    # OpenClaw KT installer (Kraken/USD, this one)
```

## Quick start — KT only
```bash
# On the droplet, as root
scp install-droplet-linux-kt.sh droplet/main.py root@<DROPLET_IP>:/root/deliverables/
ssh root@<DROPLET_IP> "cd /root/deliverables && bash install-droplet-linux-kt.sh"
# Save the printed DROPLET_SECRET → use it in Heroku Config Vars
```

## Quick start — both QT and KT cohabit
```bash
ssh root@<DROPLET_IP> "bash install-droplet-linux-qt.sh"  # port 8000
ssh root@<DROPLET_IP> "bash install-droplet-linux-kt.sh"  # port 8001
# Two Heroku apps:
#   openclaw-dashboard-qt → DROPLET_URL=http://<IP>:8000
#   openclaw-dashboard-kt → DROPLET_URL=http://<IP>:8001
```

## Heroku Config Vars (KT app)
| Variable | Value | Purpose |
|---|---|---|
| `DASHBOARD_PASSWORD` | strong password | Login to the KT dashboard |
| `NEXTAUTH_SECRET` | `$(openssl rand -hex 32)` | JWT signing on Heroku |
| `DROPLET_URL` | `http://<IP>:8001` | KT backend URL |
| `DROPLET_SECRET` | from installer output | Header `X-OpenClaw-Secret` |
| `DROPLET_HOST` | `<IP>` | for SSH remote control |
| `DROPLET_USER` | `root` | for SSH remote control |
| `DROPLET_SSH_PASSWORD` | root password | for systemctl start/stop/restart from UI |
| `HEROKU_APP_URL` | `https://openclaw-dashboard-kt.herokuapp.com` | OpenRouter `HTTP-Referer` |
| `OPENROUTER_API_KEY` | `sk-or-...` | LLM (optional) |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | LLM (optional) |
| `LLM_PROVIDER` | `openrouter` or `lmstudio` | LLM (optional) |
| `LMSTUDIO_URL` | local LMStudio URL | LLM (optional) |

> **Kraken keys (`KRAKEN_API_KEY`, `KRAKEN_PRIVATE_KEY`) live ONLY on the droplet** — set them via `kt-config` or in the dashboard **Config → KT → Broker** tab. They are never sent to Heroku.
