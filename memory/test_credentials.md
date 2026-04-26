# OpenClawKT — Test Credentials

## Dashboard authentication
Single-password JWT auth (mirrors OpenClawQT pattern):
- **Password**: `openclaw2026` (env: `DASHBOARD_PASSWORD`)
- **JWT Secret**: configured via `DASHBOARD_SECRET` env var
- **Token expiry**: 12 hours

## Auth endpoints
- `POST /api/auth/login` body `{"password": "openclaw2026"}` → returns `{token, expires_in}`
- `GET /api/auth/me` (Bearer token) → returns subject

## Kraken API keys
Set in `Config` page or via env vars on Heroku/Droplet:
- `KRAKEN_API_KEY` — your Kraken API public key
- `KRAKEN_PRIVATE_KEY` — your Kraken API private (base64) key
- Without keys, public market data (Scanner / OHLC / Order Book / Ticker) still works.
- Private endpoints (`/api/trading/*`) require valid keys.

## Quick test
```
TOKEN=$(curl -s -X POST $REACT_APP_BACKEND_URL/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"password":"openclaw2026"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")

curl -H "Authorization: Bearer $TOKEN" "$REACT_APP_BACKEND_URL/api/market/scanner?quote=USD&limit=5"
```
