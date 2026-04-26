# OpenClawKT — Product Requirements Document

## Original Problem Statement
> Construis un nouveau repo similaire à OpenClawQT, nommé OpenClawKT, architecturé pour trader avec Kraken.com (cryptomonnaie 24h/7j) en utilisant l'API Kraken. Mêmes patterns que QT mais pour Kraken : scraping/sélection de paires intéressantes, dashboard, trading 24/7, backtesting, gestion de portefeuille, alertes. Backend = même Droplet Linux que OpenClawQT ; Heroku sert le frontend en web app dédiée pour Kraken.

## Architecture (mirrors OpenClawQT)
- **Backend (Droplet, FastAPI)**: `/app/backend/server.py`
  - Single-password JWT auth (`DASHBOARD_PASSWORD` → JWT 12h)
  - MongoDB-backed config, signals, logs, backtests, alerts, bot_state
  - Background tasks (asyncio): `log_ticker` (live signal stream when bot running) + `alerts_ticker` (price alert evaluation every 30s)
  - **Kraken REST client** (`KrakenClient`) with HMAC-SHA512 nonce signing for private endpoints
  - LLM router (OpenRouter / LMStudio) with mock fallback (same as QT)
- **Frontend (CRA + shadcn/ui + Tailwind, dark trading-terminal theme)**: pages = Dashboard, Scanner (NEW), Trading (NEW), Signals, Alerts (NEW), Backtest, Logs, Models, Config

## Personas
- **Crypto trader** running a 24/7 bot on Kraken needing scanner-driven pair selection, manual order entry, automated strategies, alerts, and historical backtests.

## Core Requirements (Static)
1. JWT password-based auth (mirrors QT exactly)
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
- Visual reproduction of OpenClawQT layout (sidebar + main + status footer) in azure/rose palette per design_guidelines.json

## Backlog (P1)
- WebSocket Kraken public feed for sub-second ticker updates
- Live trading bot orchestrator (currently log_ticker simulates signals while bot is RUNNING)
- Multi-user support if needed (currently single shared dashboard like QT)
- Heroku Next.js middleware proxy (`deliverables/heroku/`) needs to be re-targeted from QT routes to KT routes for production deployment

## P2 / Future
- TradingView-style candlestick charts (lightweight-charts) instead of recharts line
- Risk management auto-sizing based on `RISK_PER_TRADE_PERCENT` + ATR
- Telegram/Discord alert webhooks
- Strategy editor UI (edit params per bot)

## Deployment notes
- **Droplet**: same Ubuntu host as OpenClawQT can run this backend on a different port (e.g. 8001) under systemd, sharing Mongo
- **Heroku**: new web app for KT frontend (REACT_APP_BACKEND_URL → droplet public URL); Procfile already configured for Next.js middleware in `deliverables/heroku/`
- Secrets: `DASHBOARD_PASSWORD`, `DASHBOARD_SECRET`, `KRAKEN_API_KEY`, `KRAKEN_PRIVATE_KEY`, `OPENROUTER_API_KEY` (optional)
