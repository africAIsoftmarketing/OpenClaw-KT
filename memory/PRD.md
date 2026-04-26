# OpenClaw Dashboard — QT Edition — PRD

## Problem statement (original)
Build a full-stack trading bot management dashboard ("OpenClaw Dashboard — QT Edition") with three layers:
- Frontend+Middleware on Heroku (Next.js 14)
- Backend on Linux Droplet (FastAPI + Questrade QT bot)
- LLM via OpenRouter API and/or LMStudio (selectable)

User chose (1a, 2a, 3a, 4a, 5a):
1a — adapt preview stack to React+FastAPI+MongoDB inside `/app`; ship Heroku/Droplet files as deliverables.
2a — real OpenRouter + LMStudio integration (falls back to mocks when keys missing).
3a — simple `DASHBOARD_PASSWORD` login → JWT.
4a — mock Questrade/QT behaviour inside container; real QT + FastAPI droplet files in `/app/deliverables`.
5a — seed 50 demo signals + default config on first startup.

## Architecture
- Backend: /app/backend/server.py (single-file FastAPI) + MongoDB via MONGO_URL
- Frontend: React (CRA) at /app/frontend — shadcn/ui + Tailwind + recharts + sonner
- Deliverables for production in /app/deliverables:
  - install-droplet-linux.sh, droplet/main.py, droplet/requirements.txt
  - heroku/Procfile, heroku/.env.example, README.md

## Implemented (v1 — 2026-02)
- Auth: POST /api/auth/login (DASHBOARD_PASSWORD → JWT HS256), GET /api/auth/me
- Health: GET /api/backends/health (no auth)
- Bot: GET /api/bots/status, POST /api/bots/qt/start, POST /api/bots/qt/stop
- Config: GET/PUT /api/config/qt (QT + LLM env vars, masked secrets)
- Logs: GET /api/logs/qt + WS /api/logs/qt/stream?token=...
- Signals: GET /api/signals (last 100)
- Backtest: POST /api/backtest — simulated equity curve + metrics
- LLM: GET /api/llm/openrouter/models, GET /api/llm/lmstudio/models,
       POST /api/llm/openrouter/query, POST /api/llm/lmstudio/query,
       POST /api/llm/query (unified, fallback on error),
       GET /api/llm/ping
- Frontend pages: /login, /, /config, /logs, /models, /signals, /backtest
- Seeded 50 demo signals, bot_state, default config, default log buffer
- log_ticker background task generates new logs + signals while bot running
- Offline banner + graceful degradation + toast notifications
- Dark terminal theme (Geist + JetBrains Mono, amber accent)
- 100% pass on backend (18 tests) + frontend flows

## User personas
- Quant trader running an algorithmic bot (Questrade/TSX/CAD) who needs live visibility + kill switch + per-task LLM routing.

## Backlog (prioritised)
- P1: Hook real Droplet FastAPI via DROPLET_URL (currently backend self-hosts mock).
- P1: Rate-limit /api/auth/login (slowapi or in-memory counter).
- P2: Split server.py into routers (auth, bots, config, llm, backtest).
- P2: Real Questrade integration (OAuth2 refresh) when user provides token.
- P2: Backtest: accept real historical candles via Questrade.
- P3: Structured WS cancellation on shutdown; heartbeat/ping.
- P3: CORS allow_origins narrowing (currently * with credentials).
- P3: Export /backtest results as CSV.

## Next tasks
- Wait for user: OPENROUTER_API_KEY, LMSTUDIO_URL, Questrade refresh token → switch from mock to live.
- Optionally deploy: run bash /app/deliverables/install-droplet-linux.sh on a Droplet.
