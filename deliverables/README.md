# OpenClaw Dashboard — QT Edition

Trading bot management dashboard with three layers:

```
[OpenRouter API]   [LMStudio Server]
       \             /
        \           /
 [Heroku — Next.js / Dashboard middleware]
           |
           | REST/WebSocket
           v
 [Droplet Linux :8000  — openclaw-qt + FastAPI]
           |
           v
       Questrade API  (TSX / TSXV / CAD)
```

Current **/app** preview is an equivalent single-container implementation
(React + FastAPI + MongoDB) for development & demo — the same API contract as
the production Droplet + Heroku split in `deliverables/`.

---

## 1. Droplet (Ubuntu 24.04 clean)

```bash
# Copy the deliverables folder to your fresh Droplet:
scp -r deliverables root@DROPLET_IP:/root/openclaw-installer
ssh root@DROPLET_IP
cd /root/openclaw-installer
bash install-droplet-linux.sh
```

The script installs: python3, venv, firewall, QT bot tree, FastAPI backend,
systemd services, aliases, and generates a `DROPLET_SECRET`. Save it for Heroku.

Then:
```bash
oc-config                      # fill QUESTRADE_REFRESH_TOKEN, ACCOUNT_ID
scp nemo_strategy.py root@DROPLET_IP:/root/    # (optional)
systemctl restart openclaw-qt
oc-logs-qt                     # follow
```

API docs: `http://DROPLET_IP:8000/docs`

## 2. Heroku (Next.js middleware)

```bash
cd your-nextjs-app
heroku create openclaw-dashboard
heroku config:set \
  DROPLET_URL=http://DROPLET_IP:8000 \
  DROPLET_SECRET=... \
  OPENROUTER_API_KEY=sk-or-... \
  LMSTUDIO_URL=http://LMSTUDIO_IP:1234 \
  LLM_PROVIDER=openrouter \
  NEXTAUTH_SECRET=$(openssl rand -hex 32) \
  DASHBOARD_PASSWORD=... \
  HEROKU_APP_URL=https://openclaw-dashboard.herokuapp.com
git push heroku main
```

`heroku/Procfile` and `heroku/.env.example` are provided.

## 3. LLM providers

- **OpenRouter** — set `OPENROUTER_API_KEY` in Config page or env. The dashboard
  fetches `GET /v1/models` and lets you pick one per task (signal / risk /
  sentiment / summary). Headers `HTTP-Referer` and `X-Title` are sent on every
  request per OpenRouter policy.
- **LMStudio** — set `LMSTUDIO_URL` (OpenAI-compatible). Same `/v1/models` +
  `/v1/chat/completions` contract.
- Toggle the active provider from `/models` page. Unified `/api/llm/query`
  route auto-picks the provider, and falls back to the other if the primary
  errors out.

## 4. Dashboard preview (local `/app`)

Default login : **`openclaw2026`** (env `DASHBOARD_PASSWORD`).

Pages:
- `/` — Dashboard (bot status, PnL CAD, positions, active LLM, recent signals)
- `/config` — env vars editor (tabs QT / LLM) with secret masking
- `/logs` — live log stream (WebSocket, color-coded)
- `/models` — OpenRouter + LMStudio model selector, per-task routing, latency
- `/signals` — last 100 signals table
- `/backtest` — parameterised backtest with equity curve + metrics

## 5. Files in `deliverables/`

| Path | Purpose |
|---|---|
| `install-droplet-linux.sh` | One-shot installer for fresh Ubuntu 24.04 |
| `droplet/main.py` | FastAPI backend running on Droplet :8000 |
| `droplet/requirements.txt` | Python deps for FastAPI service |
| `heroku/Procfile` | Heroku web process |
| `heroku/.env.example` | Heroku env var reference |

## 6. Security

- `X-OpenClaw-Secret` header validated by Droplet on every request
- Dashboard login guarded by `DASHBOARD_PASSWORD` → JWT (HS256)
- Secrets masked with reveal toggle in Config UI
- `ufw` opens only 22 (SSH) and 8000 (API)
