# OpenClaw Dashboard — Heroku (Next.js 14)

Frontend + middleware for OpenClaw KT Edition. Proxies to the Linux Droplet
(`DROPLET_URL`) and to OpenRouter / LMStudio for LLM routing.

## Deploy

```bash
heroku create openclaw-dashboard
heroku buildpacks:set heroku/nodejs
heroku config:set \
  DROPLET_URL=http://DROPLET_IP:8000 \
  DROPLET_SECRET=... \
  DASHBOARD_PASSWORD=change_me \
  NEXTAUTH_SECRET=$(openssl rand -hex 32) \
  OPENROUTER_API_KEY=sk-or-... \
  OPENROUTER_BASE_URL=https://openrouter.ai/api/v1 \
  LMSTUDIO_URL=http://LMSTUDIO_IP:1234 \
  LLM_PROVIDER=openrouter \
  HEROKU_APP_URL=https://openclaw-dashboard.herokuapp.com

git push heroku main
```

Heroku auto-detects Node.js via root `package.json`. The `Procfile` runs
`npm start` → `next start -p $PORT`.

## Pages

- `/login` — password gate (DASHBOARD_PASSWORD)
- `/` — dashboard (status + PnL + signals snippet)
- `/config` — env var editor (KT + LLM tabs)
- `/logs` — live log stream (polls Droplet)
- `/models` — OpenRouter + LMStudio selector + provider toggle
- `/signals` — last 100 signals
- `/backtest` — equity curve + metrics

## API routes (Next.js)

```
POST /api/auth/login
GET  /api/backends/health
GET  /api/bots/status
POST /api/bots/kt/start
POST /api/bots/kt/stop
GET  /api/config/kt
PUT  /api/config/kt
GET  /api/signals
POST /api/backtest
GET  /api/llm/openrouter/models
POST /api/llm/openrouter/query
GET  /api/llm/lmstudio/models
POST /api/llm/lmstudio/query
POST /api/llm/query        # unified (auto fallback)
GET  /api/llm/ping
```

All authenticated routes require `Authorization: Bearer <jwt>` (HS256,
`NEXTAUTH_SECRET`). Droplet calls always add `X-OpenClaw-Secret: $DROPLET_SECRET`.
