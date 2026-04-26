# OpenClawKT — Product Requirements Document

## Original Problem Statement
> Construis un nouveau repo nommé OpenClawKT, architecturé pour trader avec Kraken.com (cryptomonnaie 24h/7j) en utilisant l'API Kraken. Backend = Droplet Linux ; Heroku sert le frontend en web app dédiée pour Kraken. Fonctionnalités : scraping/sélection de paires intéressantes, dashboard, trading 24/7, backtesting, gestion de portefeuille, alertes.

## Architecture
- **Backend (Droplet, FastAPI, port 8001)**: `/app/backend/server.py`
  - Single-password JWT auth (`DASHBOARD_PASSWORD` → JWT 12h)
  - MongoDB-backed config, signals, logs, backtests, alerts, bot_state
  - Background tasks (asyncio): `log_ticker` (live signal stream when bot running) + `alerts_ticker` (price alert evaluation every 30s)
  - **Kraken REST client** (`KrakenClient`) with HMAC-SHA512 nonce signing for private endpoints
  - LLM router (OpenRouter / LMStudio) with mock fallback
- **Frontend (CRA + shadcn/ui + Tailwind, dark trading-terminal theme)**: pages = Dashboard, Scanner, Trading, Signals, Alerts, Backtest, Logs, Models, Config

## Personas
- **Crypto trader** running a 24/7 bot on Kraken needing scanner-driven pair selection, manual order entry, automated strategies, alerts, and historical backtests.

## Core Requirements (Static)
1. JWT password-based auth
2. Live Kraken public market data (Ticker, OHLC, Depth, AssetPairs)
3. Authenticated trading (Balance, AddOrder, OpenOrders, ClosedOrders, CancelOrder)
4. Pair scanner ranking by volume / volatility / change / momentum / trades
5. Strategy engine (sma_cross, rsi_oversold, momentum, breakout_vol, mean_reversion)
6. Backtest with real Kraken OHLC + simulation fallback
7. Price alerts (above/below) with 30s evaluation
8. Persistent config in MongoDB (KT + LLM groups)
9. Live log stream (WebSocket + REST poll)

## Implemented (2026-04-26)
- Full backend (`/api/*` namespace): auth, health, bot status/start/stop (kt key), config GET/PUT, logs (REST + WS), signals, backtest (live Kraken + simulation), market (pairs/ticker/ohlc/orderbook/scanner), trading (balance/order/open/closed/cancel), alerts CRUD, LLM router with mocks
- Full frontend: Login, Dashboard with PnL/positions, Scanner page (live Kraken scrape with sort/filter), Trading page (chart + order book + order form + balances + open orders), Signals, Alerts CRUD, Backtest with equity curve, Logs (WS streaming), Models, Config (KT + LLM tabs incl. Kraken keys)
- 26/26 backend tests passing (live Kraken public endpoints verified)
- Heroku middleware (Next.js) routes fully under `/api/.../kt/...` namespace
- Distinct droplet installer (`install-droplet-linux-kt.sh`) → port 8001, `~/.openclaw-kt/`, services `openclaw-kt`, `openclaw-kt-api`

## Backlog (P1)
- WebSocket Kraken public feed for sub-second ticker updates
- Live trading bot orchestrator (currently log_ticker simulates signals while bot is RUNNING)
- Multi-user support if needed (currently single shared dashboard)

## P2 / Future
- TradingView-style candlestick charts (lightweight-charts) instead of recharts line
- Risk management auto-sizing based on `RISK_PER_TRADE_PERCENT` + ATR
- Telegram/Discord alert webhooks
- Strategy editor UI (edit params per bot)

## Deployment notes
- **Droplet**: install with `bash deliverables/install-droplet-linux-kt.sh` (port 8001, `~/.openclaw-kt/`)
- **Heroku**: `git push heroku main`; serves Next.js middleware from `deliverables/heroku/`; `REACT_APP_BACKEND_URL` (CRA frontend) → droplet public URL
- Secrets: `DASHBOARD_PASSWORD`, `DASHBOARD_SECRET`, `NEXTAUTH_SECRET`, `DROPLET_URL`, `DROPLET_SECRET`, `KRAKEN_API_KEY` (droplet only), `KRAKEN_PRIVATE_KEY` (droplet only), `OPENROUTER_API_KEY` (optional)
