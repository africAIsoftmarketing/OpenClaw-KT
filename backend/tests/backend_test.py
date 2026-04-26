"""Backend tests for OpenClaw Dashboard — KT (Kraken) Edition."""
import os
import json
import asyncio
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    from pathlib import Path
    env = Path("/app/frontend/.env").read_text()
    for line in env.splitlines():
        if line.startswith("REACT_APP_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
API = f"{BASE_URL}/api"
PASSWORD = "openclaw2026"


# ───────── fixtures ─────────
@pytest.fixture(scope="session")
def token():
    r = requests.post(f"{API}/auth/login", json={"password": PASSWORD}, timeout=30)
    assert r.status_code == 200, r.text
    t = r.json().get("token")
    assert t
    return t


@pytest.fixture(scope="session")
def auth(token):
    return {"Authorization": f"Bearer {token}"}


# ───────── Auth ─────────
class TestAuth:
    def test_login_ok(self):
        r = requests.post(f"{API}/auth/login", json={"password": PASSWORD}, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert isinstance(j["token"], str) and len(j["token"]) > 10
        assert j.get("expires_in") == 60 * 60 * 12  # 43200

    def test_login_wrong(self):
        r = requests.post(f"{API}/auth/login", json={"password": "nope"}, timeout=30)
        assert r.status_code == 401

    def test_me(self, auth):
        r = requests.get(f"{API}/auth/me", headers=auth, timeout=30)
        assert r.status_code == 200
        assert r.json().get("sub") == "dashboard"

    def test_me_no_token(self):
        r = requests.get(f"{API}/auth/me", timeout=30)
        assert r.status_code == 401

    def test_me_bad_token(self):
        r = requests.get(f"{API}/auth/me",
                         headers={"Authorization": "Bearer junk.token.here"}, timeout=30)
        assert r.status_code == 401

    def test_protected_requires_auth(self):
        r = requests.get(f"{API}/bots/status", timeout=30)
        assert r.status_code == 401


# ───────── Health ─────────
class TestHealth:
    def test_backends_health(self):
        r = requests.get(f"{API}/backends/health", timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert j.get("status") in ("ok", "degraded")
        assert "droplet_online" in j
        assert "latency_ms" in j
        assert "timestamp" in j


# ───────── Bot control ─────────
class TestBot:
    def test_status_fields(self, auth):
        r = requests.get(f"{API}/bots/status", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        for k in ("running", "daily_pnl_usd", "open_positions",
                  "last_signal_at", "active_llm_provider"):
            assert k in j, f"missing {k}: {j}"

    def test_start_stop(self, auth):
        r = requests.post(f"{API}/bots/kt/start", headers=auth, timeout=30)
        assert r.status_code == 200 and r.json().get("running") is True
        s = requests.get(f"{API}/bots/status", headers=auth, timeout=30).json()
        assert s["running"] is True
        r = requests.post(f"{API}/bots/kt/stop", headers=auth, timeout=30)
        assert r.status_code == 200 and r.json().get("running") is False
        s = requests.get(f"{API}/bots/status", headers=auth, timeout=30).json()
        assert s["running"] is False


# ───────── Config ─────────
class TestConfig:
    def test_get(self, auth):
        r = requests.get(f"{API}/config/kt", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert "values" in j and isinstance(j["values"], dict)
        v = j["values"]
        assert v.get("EXCHANGE") == "Kraken"
        assert v.get("CURRENCY") == "USD"
        assert "KRAKEN_API_KEY" in v
        assert "KRAKEN_PRIVATE_KEY" in v
        assert "LLM_PROVIDER" in v

    def test_put_merge(self, auth):
        payload = {"values": {"TEST_KEY": "hello", "MAX_POSITION_SIZE_USD": "5555"}}
        r = requests.put(f"{API}/config/kt", json=payload, headers=auth, timeout=30)
        assert r.status_code == 200
        vals = r.json()["values"]
        assert vals["TEST_KEY"] == "hello"
        assert vals["MAX_POSITION_SIZE_USD"] == "5555"
        # verify persistence
        g = requests.get(f"{API}/config/kt", headers=auth, timeout=30).json()
        assert g["values"]["TEST_KEY"] == "hello"
        # ensure other keys preserved
        assert "LLM_PROVIDER" in g["values"]
        assert g["values"]["EXCHANGE"] == "Kraken"


# ───────── Logs ─────────
class TestLogs:
    def test_logs_list(self, auth):
        r = requests.get(f"{API}/logs/kt?limit=50", headers=auth, timeout=30)
        assert r.status_code == 200
        arr = r.json()
        assert isinstance(arr, list) and len(arr) > 0
        for key in ("ts", "level", "message"):
            assert key in arr[0]


# ───────── Signals ─────────
class TestSignals:
    def test_signals_list(self, auth):
        r = requests.get(f"{API}/signals?limit=10", headers=auth, timeout=30)
        assert r.status_code == 200
        arr = r.json()
        assert isinstance(arr, list) and len(arr) > 0
        s = arr[0]
        for key in ("id", "timestamp", "symbol", "action", "confidence",
                    "strategy", "status", "llm_model", "price_usd"):
            assert key in s, f"missing {key}"
        assert isinstance(s["price_usd"], (int, float))


# ───────── Backtest ─────────
class TestBacktest:
    def test_backtest(self, auth):
        payload = {"symbol": "XBTUSD", "start_date": "2024-10-01",
                   "end_date": "2024-11-01", "strategy": "sma_cross"}
        r = requests.post(f"{API}/backtest", json=payload, headers=auth, timeout=90)
        assert r.status_code == 200
        j = r.json()
        assert j.get("data_source") in ("kraken", "simulation")
        assert isinstance(j.get("equity_curve"), list) and len(j["equity_curve"]) > 10
        m = j["metrics"]
        for key in ("sharpe", "max_drawdown_pct", "win_rate",
                    "total_trades", "return_pct", "final_equity_usd"):
            assert key in m, f"missing metric {key}"


# ───────── Kraken public market ─────────
class TestMarket:
    def test_pairs(self, auth):
        r = requests.get(f"{API}/market/pairs", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert "pairs" in j and isinstance(j["pairs"], list) and len(j["pairs"]) > 10
        p = j["pairs"][0]
        for k in ("id", "wsname", "base", "quote", "altname"):
            assert k in p

    def test_ticker(self, auth):
        r = requests.get(f"{API}/market/ticker/XBTUSD", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert isinstance(j, dict) and len(j) > 0
        first = next(iter(j.values()))
        assert "c" in first  # last trade close

    def test_ohlc(self, auth):
        r = requests.get(f"{API}/market/ohlc/XBTUSD?interval=60", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert j.get("pair") in ("XBTUSD", "XXBTZUSD")
        assert isinstance(j.get("candles"), list) and len(j["candles"]) > 0
        c = j["candles"][0]
        for k in ("time", "open", "high", "low", "close", "volume"):
            assert k in c

    def test_orderbook(self, auth):
        r = requests.get(f"{API}/market/orderbook/XBTUSD", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert "asks" in j and "bids" in j
        assert len(j["asks"]) > 0 and len(j["bids"]) > 0
        a = j["asks"][0]
        assert "price" in a and "volume" in a

    def test_scanner(self, auth):
        r = requests.get(
            f"{API}/market/scanner",
            params={"quote": "USD", "min_volume": 1000000, "sort_by": "volume", "limit": 10},
            headers=auth, timeout=60,
        )
        assert r.status_code == 200
        j = r.json()
        assert "results" in j and isinstance(j["results"], list)
        assert j.get("total", 0) > 0
        assert len(j["results"]) > 0
        row = j["results"][0]
        for k in ("pair", "wsname", "base", "quote", "price", "change_24h_pct",
                  "volatility_pct", "volume_24h_usd", "momentum"):
            assert k in row, f"missing {k}"
        # sorted desc by volume
        vols = [r["volume_24h_usd"] for r in j["results"]]
        assert vols == sorted(vols, reverse=True)


# ───────── Kraken private (no keys configured) ─────────
class TestTradingNoKeys:
    def test_balance_400(self, auth):
        r = requests.get(f"{API}/trading/balance", headers=auth, timeout=30)
        assert r.status_code == 400
        assert "Kraken API keys not configured" in r.text

    def test_order_400(self, auth):
        payload = {"pair": "XBTUSD", "type": "buy", "ordertype": "market", "volume": "0.001"}
        r = requests.post(f"{API}/trading/order", json=payload, headers=auth, timeout=30)
        assert r.status_code == 400
        assert "Kraken API keys not configured" in r.text


# ───────── Alerts CRUD ─────────
class TestAlerts:
    def test_alert_crud(self, auth):
        # Create
        payload = {"pair": "XBTUSD", "condition": "price_above", "value": 999999.0,
                   "note": "TEST_alert", "enabled": True}
        r = requests.post(f"{API}/alerts", json=payload, headers=auth, timeout=30)
        assert r.status_code == 200
        a = r.json()
        for k in ("id", "pair", "condition", "value", "enabled"):
            assert k in a
        assert a["pair"] == "XBTUSD"
        alert_id = a["id"]

        # List
        r = requests.get(f"{API}/alerts", headers=auth, timeout=30)
        assert r.status_code == 200
        arr = r.json()
        assert isinstance(arr, list)
        assert any(x["id"] == alert_id for x in arr)

        # Delete
        r = requests.delete(f"{API}/alerts/{alert_id}", headers=auth, timeout=30)
        assert r.status_code == 200
        assert r.json().get("ok") is True

        # Verify removed
        r = requests.get(f"{API}/alerts", headers=auth, timeout=30)
        assert all(x["id"] != alert_id for x in r.json())


# ───────── LLM ─────────
class TestLLM:
    def test_openrouter_models_mock(self, auth):
        r = requests.get(f"{API}/llm/openrouter/models", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert j["source"] == "mock"
        assert isinstance(j["data"], list) and len(j["data"]) >= 5

    def test_lmstudio_models(self, auth):
        r = requests.get(f"{API}/llm/lmstudio/models", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert "source" in j and "data" in j

    def test_ping(self, auth):
        r = requests.get(f"{API}/llm/ping", headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert "openrouter_ms" in j and "lmstudio_ms" in j

    def test_query_mock(self, auth):
        payload = {"provider": "openrouter", "model": "openai/gpt-4o-mini",
                   "messages": [{"role": "user", "content": "hi"}]}
        r = requests.post(f"{API}/llm/query", json=payload, headers=auth, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert j.get("mocked") is True
        assert "content" in j
