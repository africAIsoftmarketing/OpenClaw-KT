"""OpenClaw Dashboard — KT Edition — unified backend (middleware + droplet mock).

Same architecture as OpenClawQT but targets Kraken.com for 24/7 crypto trading
instead of Questrade for TSX equities.
"""
from fastapi import FastAPI, APIRouter, HTTPException, Depends, WebSocket, WebSocketDisconnect, Header, Query
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os, logging, random, asyncio, time, uuid, math, base64, hashlib, hmac, urllib.parse
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta
import httpx
import jwt as pyjwt

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

MONGO_URL = os.environ['MONGO_URL']
DB_NAME = os.environ['DB_NAME']
DASHBOARD_PASSWORD = os.environ.get('DASHBOARD_PASSWORD', 'openclaw2026')
DASHBOARD_SECRET = os.environ.get('DASHBOARD_SECRET', 'change-me')
OPENROUTER_BASE_URL = os.environ.get('OPENROUTER_BASE_URL', 'https://openrouter.ai/api/v1')
HEROKU_APP_URL = os.environ.get('HEROKU_APP_URL', 'https://openclawkt.local')
KRAKEN_API_URL = os.environ.get('KRAKEN_API_URL', 'https://api.kraken.com')

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger("openclawkt")

app = FastAPI(title="OpenClawKT Dashboard API")
api_router = APIRouter(prefix="/api")

# ─────────────────────── Auth helpers ───────────────────────
def _issue_token(subject: str = "dashboard") -> str:
    return pyjwt.encode(
        {"sub": subject, "iat": int(time.time()), "exp": int(time.time()) + 60*60*12},
        DASHBOARD_SECRET, algorithm="HS256",
    )

def require_auth(authorization: Optional[str] = Header(None)) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing bearer token")
    token = authorization.split(" ", 1)[1]
    try:
        data = pyjwt.decode(token, DASHBOARD_SECRET, algorithms=["HS256"])
        return data.get("sub", "dashboard")
    except Exception:
        raise HTTPException(401, "Invalid token")

# ─────────────────────── Models ───────────────────────
class LoginReq(BaseModel):
    password: str

class ConfigUpdate(BaseModel):
    values: Dict[str, str]

class BacktestReq(BaseModel):
    symbol: str
    start_date: str
    end_date: str
    strategy: str = "sma_cross"
    max_position_size_usd: float = 5000
    stop_loss_percent: float = 3.0
    take_profit_percent: float = 6.0

class LLMQueryReq(BaseModel):
    provider: Optional[str] = None
    model: str
    messages: List[Dict[str, str]]
    temperature: float = 0.7
    max_tokens: Optional[int] = 256

class OrderReq(BaseModel):
    pair: str
    type: str            # buy | sell
    ordertype: str = "market"  # market | limit
    volume: str
    price: Optional[str] = None
    leverage: Optional[str] = None
    validate_only: bool = True  # safety: dry-run by default

class AlertReq(BaseModel):
    pair: str
    condition: str  # price_above | price_below
    value: float
    note: Optional[str] = ""
    enabled: bool = True

# ─────────────────────── Defaults / Seed ───────────────────────
DEFAULT_KT_CONFIG = {
    "OPENCLAW_MODE": "sandbox", "CURRENCY": "USD", "EXCHANGE": "Kraken",
    "KRAKEN_API_KEY": "", "KRAKEN_PRIVATE_KEY": "",
    "BASE_QUOTE": "USD", "TRADING_ENABLED": "false",
    "MAX_POSITION_SIZE_USD": "5000", "MAX_DAILY_LOSS_USD": "500",
    "MAX_OPEN_POSITIONS": "10", "STOP_LOSS_PERCENT": "3.0", "TAKE_PROFIT_PERCENT": "6.0",
    "MAX_ORDER_VALUE_USD": "10000", "RISK_PER_TRADE_PERCENT": "1.0",
    "MARKET_OPEN": "00:00", "MARKET_CLOSE": "24:00", "TIMEZONE": "UTC",
    "STRATEGY_PRIMARY": "sma_cross", "SIGNAL_THRESHOLD": "0.65", "LOOKBACK_PERIOD": "20",
    "SMA_FAST": "9", "SMA_SLOW": "21", "RSI_PERIOD": "14",
    "RSI_OVERSOLD": "30", "RSI_OVERBOUGHT": "70",
    "SCANNER_MIN_VOLUME_USD": "1000000", "SCANNER_QUOTE": "USD",
    "LLM_PROVIDER": "openrouter",
    "LLM_MODEL_SIGNAL": "openai/gpt-4o-mini", "LLM_MODEL_RISK": "openai/gpt-4o-mini",
    "LLM_MODEL_SENTIMENT": "openai/gpt-4o-mini", "LLM_MODEL_SUMMARY": "openai/gpt-4o-mini",
    "OPENROUTER_API_KEY": "", "OPENROUTER_BASE_URL": "https://openrouter.ai/api/v1",
    "LMSTUDIO_URL": "http://localhost:1234",
}

SEED_PAIRS = ["XBT/USD", "ETH/USD", "SOL/USD", "ADA/USD", "DOT/USD",
              "AVAX/USD", "MATIC/USD", "LINK/USD", "ATOM/USD", "XRP/USD"]
SEED_STRATEGIES = ["sma_cross", "rsi_oversold", "momentum", "breakout_vol", "mean_reversion"]
SEED_MODELS = ["openai/gpt-4o-mini", "anthropic/claude-3.5-haiku", "meta-llama/llama-3.1-8b-instruct"]
LOG_LEVELS = ["INFO", "WARN", "ERROR", "SIGNAL"]


async def seed_if_empty():
    if not await db.config.find_one({"_id": "kt"}):
        await db.config.insert_one({"_id": "kt", "values": DEFAULT_KT_CONFIG, "updated_at": datetime.now(timezone.utc).isoformat()})
    if not await db.bot_state.find_one({"_id": "kt"}):
        await db.bot_state.insert_one({
            "_id": "kt", "running": False, "started_at": None,
            "daily_pnl_usd": 0.0, "open_positions": 0, "last_signal_at": None,
            "last_llm_model": "openai/gpt-4o-mini", "active_llm_provider": "openrouter",
        })
    if await db.signals.count_documents({}) == 0:
        now = datetime.now(timezone.utc)
        docs = []
        for i in range(50):
            pair = random.choice(SEED_PAIRS)
            base_price = {"XBT/USD": 65000, "ETH/USD": 3500, "SOL/USD": 180,
                          "ADA/USD": 0.55, "DOT/USD": 7.5, "AVAX/USD": 35,
                          "MATIC/USD": 0.85, "LINK/USD": 16, "ATOM/USD": 9,
                          "XRP/USD": 0.62}.get(pair, 100)
            docs.append({
                "id": str(uuid.uuid4()),
                "timestamp": (now - timedelta(minutes=15*i)).isoformat(),
                "symbol": pair,
                "action": random.choice(["BUY", "SELL"]),
                "confidence": round(random.uniform(0.55, 0.95), 3),
                "strategy": random.choice(SEED_STRATEGIES),
                "status": random.choices(["executed", "pending", "rejected"], weights=[6,2,2])[0],
                "llm_model": random.choice(SEED_MODELS),
                "price_usd": round(base_price * random.uniform(0.95, 1.05), 4),
            })
        await db.signals.insert_many(docs)
    if await db.logs.count_documents({}) == 0:
        now = datetime.now(timezone.utc)
        msgs = [
            ("INFO", "engine started — mode=sandbox currency=USD exchange=Kraken"),
            ("INFO", "loaded sma_cross strategy v1.0 — fast=9 slow=21"),
            ("INFO", "Kraken client initialized — endpoint=api.kraken.com"),
            ("SIGNAL", "XBT/USD BUY conf=0.82 strategy=sma_cross"),
            ("INFO", "order placed id=ord_f39a size=0.005 price=64850"),
            ("WARN", "rate limit approaching — backing off 5s"),
            ("SIGNAL", "ETH/USD SELL conf=0.71 strategy=rsi_oversold"),
            ("ERROR", "OpenRouter timeout — falling back to cached signal"),
            ("INFO", "daily pnl updated: +245.30 USD"),
            ("INFO", "scanner cycle complete — 87 pairs analyzed"),
        ]
        docs = [{"ts": (now - timedelta(seconds=30*i)).isoformat(), "level": lvl, "message": msg}
                for i, (lvl, msg) in enumerate(reversed(msgs))]
        await db.logs.insert_many(docs)
    # Indexes
    await db.alerts.create_index("created_at")
    await db.signals.create_index([("timestamp", -1)])
    await db.logs.create_index([("ts", -1)])


# ─────────────────────── Kraken client ───────────────────────
class KrakenClient:
    def __init__(self):
        self.base_url = KRAKEN_API_URL
        self._nonce_counter = 0

    async def _keys(self) -> tuple[str, str]:
        cfg = await db.config.find_one({"_id": "kt"}) or {"values": {}}
        v = cfg.get("values", {})
        api_key = v.get("KRAKEN_API_KEY") or os.environ.get("KRAKEN_API_KEY", "")
        priv = v.get("KRAKEN_PRIVATE_KEY") or os.environ.get("KRAKEN_PRIVATE_KEY", "")
        return api_key, priv

    def _next_nonce(self) -> str:
        self._nonce_counter += 1
        return str(int(time.time() * 1000) + self._nonce_counter)

    def _sign(self, urlpath: str, data: dict, private_key: str) -> str:
        postdata = urllib.parse.urlencode(data)
        encoded = (str(data["nonce"]) + postdata).encode()
        message = urlpath.encode() + hashlib.sha256(encoded).digest()
        mac = hmac.new(base64.b64decode(private_key), message, hashlib.sha512)
        return base64.b64encode(mac.digest()).decode()

    async def public(self, endpoint: str, params: Optional[dict] = None) -> dict:
        url = f"{self.base_url}/0/public/{endpoint}"
        async with httpx.AsyncClient(timeout=20.0) as c:
            r = await c.get(url, params=params or {})
            r.raise_for_status()
            data = r.json()
            if data.get("error"):
                raise HTTPException(400, f"Kraken: {data['error']}")
            return data.get("result", {})

    async def private(self, endpoint: str, data: Optional[dict] = None) -> dict:
        api_key, private_key = await self._keys()
        if not api_key or not private_key:
            raise HTTPException(400, "Kraken API keys not configured (KRAKEN_API_KEY / KRAKEN_PRIVATE_KEY)")
        urlpath = f"/0/private/{endpoint}"
        body = dict(data or {})
        body["nonce"] = self._next_nonce()
        signature = self._sign(urlpath, body, private_key)
        headers = {"API-Key": api_key, "API-Sign": signature,
                   "Content-Type": "application/x-www-form-urlencoded"}
        async with httpx.AsyncClient(timeout=20.0) as c:
            r = await c.post(self.base_url + urlpath,
                             data=urllib.parse.urlencode(body), headers=headers)
            r.raise_for_status()
            res = r.json()
            if res.get("error"):
                raise HTTPException(400, f"Kraken: {res['error']}")
            return res.get("result", {})

kraken = KrakenClient()


# ─────────────────────── Strategy helpers ───────────────────────
def compute_sma(values: List[float], window: int) -> List[Optional[float]]:
    out: List[Optional[float]] = [None] * len(values)
    if window <= 0 or window > len(values):
        return out
    s = sum(values[:window])
    out[window - 1] = s / window
    for i in range(window, len(values)):
        s += values[i] - values[i - window]
        out[i] = s / window
    return out

def compute_rsi(values: List[float], period: int = 14) -> List[Optional[float]]:
    out: List[Optional[float]] = [None] * len(values)
    if len(values) < period + 1:
        return out
    gains, losses = 0.0, 0.0
    for i in range(1, period + 1):
        d = values[i] - values[i - 1]
        if d >= 0: gains += d
        else: losses -= d
    avg_g, avg_l = gains / period, losses / period
    rs = avg_g / avg_l if avg_l > 0 else 0
    out[period] = 100 - 100 / (1 + rs) if avg_l > 0 else 100
    for i in range(period + 1, len(values)):
        d = values[i] - values[i - 1]
        g, l = max(d, 0), max(-d, 0)
        avg_g = (avg_g * (period - 1) + g) / period
        avg_l = (avg_l * (period - 1) + l) / period
        rs = avg_g / avg_l if avg_l > 0 else 0
        out[i] = 100 - 100 / (1 + rs) if avg_l > 0 else 100
    return out

def signal_for(strategy: str, params: dict, closes: List[float], idx: int) -> str:
    if strategy == "sma_cross":
        f = int(params.get("fast", 9)); s = int(params.get("slow", 21))
        if idx < s + 1: return "hold"
        sf = compute_sma(closes[: idx + 1], f); ss = compute_sma(closes[: idx + 1], s)
        if None in (sf[-1], ss[-1], sf[-2], ss[-2]): return "hold"
        if sf[-2] <= ss[-2] and sf[-1] > ss[-1]: return "buy"
        if sf[-2] >= ss[-2] and sf[-1] < ss[-1]: return "sell"
        return "hold"
    if strategy == "rsi_oversold":
        p = int(params.get("period", 14))
        ov = float(params.get("oversold", 30))
        ob = float(params.get("overbought", 70))
        rsi = compute_rsi(closes[: idx + 1], p)
        if rsi[-1] is None: return "hold"
        if rsi[-1] < ov: return "buy"
        if rsi[-1] > ob: return "sell"
        return "hold"
    if strategy == "momentum":
        lb = int(params.get("lookback", 10)); thr = float(params.get("threshold", 2.0))
        if idx < lb: return "hold"
        chg = (closes[idx] - closes[idx - lb]) / closes[idx - lb] * 100
        if chg > thr: return "buy"
        if chg < -thr: return "sell"
        return "hold"
    if strategy == "breakout_vol":
        lb = int(params.get("lookback", 20))
        if idx < lb: return "hold"
        recent = closes[idx - lb:idx]
        if not recent: return "hold"
        if closes[idx] > max(recent): return "buy"
        if closes[idx] < min(recent): return "sell"
        return "hold"
    if strategy == "mean_reversion":
        lb = int(params.get("lookback", 20)); k = float(params.get("k", 1.5))
        if idx < lb: return "hold"
        window = closes[idx - lb:idx]
        m = sum(window) / lb
        var = sum((x - m) ** 2 for x in window) / lb
        sd = math.sqrt(var) or 1e-9
        if closes[idx] < m - k * sd: return "buy"
        if closes[idx] > m + k * sd: return "sell"
        return "hold"
    return "hold"


# ─────────────────────── Background log + scanner + alerts ticker ───────────────────────
async def log_ticker():
    """Append a new log line periodically when bot is running."""
    while True:
        try:
            await asyncio.sleep(random.uniform(3, 6))
            state = await db.bot_state.find_one({"_id": "kt"}) or {}
            if not state.get("running"):
                continue
            level = random.choices(LOG_LEVELS, weights=[60, 15, 5, 20])[0]
            if level == "SIGNAL":
                sym = random.choice(SEED_PAIRS)
                act = random.choice(["BUY", "SELL"])
                conf = round(random.uniform(0.55, 0.95), 3)
                strat = random.choice(SEED_STRATEGIES)
                base_price = {"XBT/USD": 65000, "ETH/USD": 3500, "SOL/USD": 180}.get(sym, 50)
                msg = f"{sym} {act} conf={conf} strategy={strat}"
                sig = {
                    "id": str(uuid.uuid4()),
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "symbol": sym, "action": act, "confidence": conf, "strategy": strat,
                    "status": random.choices(["executed", "pending"], weights=[8, 2])[0],
                    "llm_model": random.choice(SEED_MODELS),
                    "price_usd": round(base_price * random.uniform(0.97, 1.03), 4),
                }
                await db.signals.insert_one(sig)
                pnl = state.get("daily_pnl_usd", 0.0) + random.uniform(-50, 80)
                await db.bot_state.update_one({"_id": "kt"}, {"$set": {
                    "last_signal_at": sig["timestamp"],
                    "last_llm_model": sig["llm_model"],
                    "daily_pnl_usd": round(pnl, 2),
                    "open_positions": random.randint(2, 8),
                }})
            elif level == "INFO":
                msg = random.choice([
                    "scanner cycle complete — 87 pairs analyzed",
                    "fetched OHLC 1h — 720 bars",
                    "risk check OK — within daily loss limit",
                    "order book refreshed — depth=25",
                    "heartbeat ok — kraken latency=180ms",
                ])
            elif level == "WARN":
                msg = random.choice([
                    "latency spike detected — 1200ms",
                    "rate limit approaching — backing off",
                    "spread wider than expected — skipping",
                ])
            else:
                msg = random.choice([
                    "Kraken 503 — retry in 10s",
                    "LLM parse error — using fallback",
                    "websocket disconnected — reconnecting",
                ])
            entry = {"ts": datetime.now(timezone.utc).isoformat(), "level": level, "message": msg}
            await db.logs.insert_one(entry)
            cnt = await db.logs.count_documents({})
            if cnt > 500:
                old = await db.logs.find({}, {"_id": 1}).sort("ts", 1).limit(cnt - 500).to_list(cnt - 500)
                if old:
                    await db.logs.delete_many({"_id": {"$in": [o["_id"] for o in old]}})
        except Exception as e:
            logger.error(f"log_ticker err: {e}")


async def alerts_ticker():
    """Check user alerts every 30s using public Kraken ticker."""
    while True:
        try:
            await asyncio.sleep(30)
            alerts = await db.alerts.find({"enabled": True, "triggered": False}).to_list(500)
            if not alerts:
                continue
            prices: Dict[str, float] = {}
            for a in alerts:
                pair = a["pair"]
                if pair not in prices:
                    try:
                        t = await kraken.public("Ticker", {"pair": pair})
                        for k, v in t.items():
                            prices[pair] = float(v["c"][0]); break
                    except Exception:
                        continue
                price = prices.get(pair)
                if price is None: continue
                cond = a["condition"]; val = float(a["value"])
                hit = (cond == "price_above" and price > val) or (cond == "price_below" and price < val)
                if hit:
                    now = datetime.now(timezone.utc)
                    await db.alerts.update_one({"_id": a["_id"]},
                                               {"$set": {"triggered": True,
                                                         "triggered_at": now.isoformat(),
                                                         "triggered_price": price}})
                    await db.logs.insert_one({"ts": now.isoformat(), "level": "WARN",
                                              "message": f"ALERT {pair} {cond} {val} (price={price})"})
        except Exception as e:
            logger.error(f"alerts_ticker err: {e}")


@app.on_event("startup")
async def _startup():
    await seed_if_empty()
    asyncio.create_task(log_ticker())
    asyncio.create_task(alerts_ticker())


@app.on_event("shutdown")
async def _shutdown():
    client.close()


# ─────────────────────── Auth endpoints ───────────────────────
@api_router.post("/auth/login")
async def login(req: LoginReq):
    if req.password != DASHBOARD_PASSWORD:
        raise HTTPException(401, "Invalid password")
    return {"token": _issue_token(), "expires_in": 60*60*12}

@api_router.get("/auth/me")
async def me(sub: str = Depends(require_auth)):
    return {"sub": sub}


# ─────────────────────── Health ───────────────────────
@api_router.get("/backends/health")
async def backends_health():
    t0 = time.time()
    try:
        await db.command("ping")
        db_ok = True
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "droplet_online": db_ok,
        "latency_ms": int((time.time() - t0) * 1000),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

@api_router.get("/")
async def root():
    return {"service": "OpenClawKT Dashboard API", "version": "1.0.0", "exchange": "Kraken"}


# ─────────────────────── Bot status / control ───────────────────────
@api_router.get("/bots/status")
async def bots_status(sub: str = Depends(require_auth)):
    state = await db.bot_state.find_one({"_id": "kt"}, {"_id": 0}) or {}
    cfg = await db.config.find_one({"_id": "kt"}, {"_id": 0}) or {"values": {}}
    state["active_llm_provider"] = cfg.get("values", {}).get("LLM_PROVIDER", "openrouter")
    return state

@api_router.post("/bots/kt/start")
async def bot_start(sub: str = Depends(require_auth)):
    await db.bot_state.update_one({"_id": "kt"}, {"$set": {
        "running": True, "started_at": datetime.now(timezone.utc).isoformat(),
    }})
    await db.logs.insert_one({"ts": datetime.now(timezone.utc).isoformat(),
                              "level": "INFO", "message": "KT bot started via dashboard (24/7 crypto)"})
    return {"ok": True, "running": True}

@api_router.post("/bots/kt/stop")
async def bot_stop(sub: str = Depends(require_auth)):
    await db.bot_state.update_one({"_id": "kt"}, {"$set": {"running": False}})
    await db.logs.insert_one({"ts": datetime.now(timezone.utc).isoformat(),
                              "level": "WARN", "message": "KT bot stopped via dashboard"})
    return {"ok": True, "running": False}


# ─────────────────────── Config ───────────────────────
@api_router.get("/config/kt")
async def get_config(sub: str = Depends(require_auth)):
    cfg = await db.config.find_one({"_id": "kt"}, {"_id": 0})
    return cfg or {"values": DEFAULT_KT_CONFIG}

@api_router.put("/config/kt")
async def put_config(update: ConfigUpdate, sub: str = Depends(require_auth)):
    cur = await db.config.find_one({"_id": "kt"}) or {"values": {}}
    merged = {**cur.get("values", {}), **update.values}
    await db.config.update_one(
        {"_id": "kt"},
        {"$set": {"values": merged, "updated_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )
    return {"ok": True, "values": merged}


# ─────────────────────── Logs ───────────────────────
@api_router.get("/logs/kt")
async def get_logs(limit: int = Query(200, ge=1, le=500), sub: str = Depends(require_auth)):
    cur = db.logs.find({}, {"_id": 0}).sort("ts", -1).limit(limit)
    items = await cur.to_list(limit)
    return list(reversed(items))

@app.websocket("/api/logs/kt/stream")
async def ws_logs(websocket: WebSocket):
    token = websocket.query_params.get("token")
    try:
        pyjwt.decode(token or "", DASHBOARD_SECRET, algorithms=["HS256"])
    except Exception:
        await websocket.close(code=4401); return
    await websocket.accept()
    initial = await db.logs.find({}, {"_id": 0}).sort("ts", -1).limit(50).to_list(50)
    for it in reversed(initial):
        await websocket.send_json(it)
    last_ts = initial[0]["ts"] if initial else datetime.now(timezone.utc).isoformat()
    try:
        while True:
            await asyncio.sleep(1.5)
            new_items = await db.logs.find({"ts": {"$gt": last_ts}}, {"_id": 0}).sort("ts", 1).to_list(50)
            for it in new_items:
                await websocket.send_json(it)
                last_ts = it["ts"]
    except WebSocketDisconnect:
        return
    except Exception as e:
        logger.error(f"ws err: {e}")


# ─────────────────────── Signals ───────────────────────
@api_router.get("/signals")
async def get_signals(limit: int = 100, sub: str = Depends(require_auth)):
    cur = db.signals.find({}, {"_id": 0}).sort("timestamp", -1).limit(limit)
    return await cur.to_list(limit)


# ─────────────────────── Backtest ───────────────────────
@api_router.post("/backtest")
async def run_backtest(req: BacktestReq, sub: str = Depends(require_auth)):
    """Run real-data backtest against Kraken OHLC; falls back to simulation
    if Kraken cannot be reached or pair invalid."""
    try:
        # Compute days span
        try:
            d1 = datetime.fromisoformat(req.start_date)
            d2 = datetime.fromisoformat(req.end_date)
            days = max(1, (d2 - d1).days)
        except Exception:
            days = 30
        since = int((datetime.now(timezone.utc) - timedelta(days=days)).timestamp())
        ohlc = await kraken.public("OHLC", {"pair": req.symbol, "interval": 60, "since": since})
        candles = []
        for k, v in ohlc.items():
            if k == "last": continue
            for row in v:
                candles.append({"time": row[0], "open": float(row[1]), "high": float(row[2]),
                                "low": float(row[3]), "close": float(row[4]), "volume": float(row[6])})
            break
        if len(candles) < 30:
            raise RuntimeError("not enough candles")

        closes = [c["close"] for c in candles]
        cash = 10000.0
        position = 0.0
        trades = []
        equity_curve = []
        for i, c in enumerate(candles):
            sig = signal_for(req.strategy, {}, closes, i)
            price = c["close"]
            if sig == "buy" and position == 0 and cash > 0:
                position = cash / price; cash = 0
                trades.append({"bar": i, "side": "buy", "price": price})
            elif sig == "sell" and position > 0:
                cash = position * price
                trades.append({"bar": i, "side": "sell", "price": price,
                               "pnl": round(cash - 10000, 2)})
                position = 0
            equity_curve.append({"bar": i, "equity": round(cash + position * price, 2)})
        final = cash + position * candles[-1]["close"]
        pnl_series = [equity_curve[i+1]["equity"] - equity_curve[i]["equity"] for i in range(len(equity_curve)-1)]
        mean = sum(pnl_series) / len(pnl_series) if pnl_series else 0
        var = sum((x - mean) ** 2 for x in pnl_series) / len(pnl_series) if pnl_series else 0
        std = math.sqrt(var) or 1e-9
        sharpe = round((mean / std) * math.sqrt(365), 3)
        peak, max_dd = equity_curve[0]["equity"] if equity_curve else 10000, 0
        for v in equity_curve:
            peak = max(peak, v["equity"])
            max_dd = max(max_dd, (peak - v["equity"]) / peak)
        wins = [t for t in trades if t.get("side") == "sell" and t.get("pnl", 0) > 0]
        sells = [t for t in trades if t.get("side") == "sell"]
        win_rate = round(len(wins) / max(len(sells), 1), 3)
        result = {
            "id": str(uuid.uuid4()),
            "symbol": req.symbol, "start_date": req.start_date, "end_date": req.end_date,
            "strategy": req.strategy, "data_source": "kraken",
            "equity_curve": equity_curve,
            "metrics": {
                "sharpe": sharpe, "max_drawdown_pct": round(max_dd * 100, 2),
                "win_rate": win_rate, "total_trades": len(sells),
                "avg_holding_time_bars": 1.0,
                "final_equity_usd": round(final, 2),
                "return_pct": round((final - 10000) / 10000 * 100, 2),
            },
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.backtests.insert_one({**result})
        return result
    except Exception as e:
        logger.warning(f"backtest live failed → fallback simulation: {e}")
        # Simulation fallback (deterministic)
        random.seed(hash(req.symbol + req.start_date + req.end_date) & 0xffffffff)
        bars = 120
        equity = [10000.0]
        trades = []
        for i in range(bars):
            delta = random.gauss(0.0015, 0.012) * equity[-1]
            equity.append(max(500, equity[-1] + delta))
            if random.random() < 0.08:
                trades.append({"bar": i, "pnl": round(delta, 2)})
        pnl_series = [equity[i+1] - equity[i] for i in range(len(equity)-1)]
        mean = sum(pnl_series) / len(pnl_series); var = sum((x - mean) ** 2 for x in pnl_series) / len(pnl_series)
        std = math.sqrt(var) or 1e-9
        sharpe = round((mean / std) * math.sqrt(365), 3)
        peak = equity[0]; max_dd = 0
        for v in equity:
            peak = max(peak, v); max_dd = max(max_dd, (peak - v) / peak)
        wins = [t for t in trades if t["pnl"] > 0]; win_rate = round(len(wins) / max(len(trades), 1), 3)
        result = {
            "id": str(uuid.uuid4()), "symbol": req.symbol, "start_date": req.start_date,
            "end_date": req.end_date, "strategy": req.strategy, "data_source": "simulation",
            "equity_curve": [{"bar": i, "equity": round(v, 2)} for i, v in enumerate(equity)],
            "metrics": {"sharpe": sharpe, "max_drawdown_pct": round(max_dd * 100, 2),
                        "win_rate": win_rate, "total_trades": len(trades),
                        "avg_holding_time_bars": round(random.uniform(4, 18), 1),
                        "final_equity_usd": round(equity[-1], 2),
                        "return_pct": round((equity[-1] - equity[0]) / equity[0] * 100, 2)},
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.backtests.insert_one({**result})
        return result


# ─────────────────────── Kraken: market data (public) ───────────────────────
@api_router.get("/market/pairs")
async def market_pairs(sub: str = Depends(require_auth)):
    res = await kraken.public("AssetPairs")
    out = []
    for k, v in res.items():
        if v.get("status") != "online":
            continue
        out.append({"id": k, "wsname": v.get("wsname", k), "base": v.get("base"),
                    "quote": v.get("quote"), "altname": v.get("altname")})
    return {"pairs": sorted(out, key=lambda x: x["wsname"])}


@api_router.get("/market/ticker/{pair}")
async def market_ticker(pair: str, sub: str = Depends(require_auth)):
    return await kraken.public("Ticker", {"pair": pair})


@api_router.get("/market/ohlc/{pair}")
async def market_ohlc(pair: str, interval: int = 60, since: Optional[int] = None, sub: str = Depends(require_auth)):
    params = {"pair": pair, "interval": interval}
    if since: params["since"] = since
    res = await kraken.public("OHLC", params)
    out = []
    for k, v in res.items():
        if k == "last": continue
        for row in v:
            out.append({"time": row[0], "open": float(row[1]), "high": float(row[2]),
                        "low": float(row[3]), "close": float(row[4]),
                        "vwap": float(row[5]), "volume": float(row[6]), "count": row[7]})
        break
    return {"pair": pair, "interval": interval, "candles": out, "last": res.get("last")}


@api_router.get("/market/orderbook/{pair}")
async def market_orderbook(pair: str, count: int = 25, sub: str = Depends(require_auth)):
    res = await kraken.public("Depth", {"pair": pair, "count": count})
    for k, v in res.items():
        return {"pair": k,
                "asks": [{"price": float(a[0]), "volume": float(a[1]), "time": a[2]} for a in v.get("asks", [])],
                "bids": [{"price": float(b[0]), "volume": float(b[1]), "time": b[2]} for b in v.get("bids", [])]}
    return {"pair": pair, "asks": [], "bids": []}


@api_router.get("/market/scanner")
async def market_scanner(quote: str = "USD", min_volume: float = 0.0,
                         sort_by: str = "volume", limit: int = 50,
                         sub: str = Depends(require_auth)):
    """Scrape & rank Kraken pairs by volume / volatility / momentum."""
    pairs_res = await kraken.public("AssetPairs")
    target = []
    for k, v in pairs_res.items():
        if v.get("status") != "online": continue
        q = v.get("quote", "")
        if quote == "USD" and q not in ("ZUSD", "USD"): continue
        if quote == "EUR" and q not in ("ZEUR", "EUR"): continue
        target.append((k, v.get("wsname", k), v.get("base", ""), q))
    if not target: return {"results": [], "total": 0}
    pair_ids = ",".join([p[0] for p in target])
    ticker = await kraken.public("Ticker", {"pair": pair_ids})
    rows = []
    for pid, wsname, base, q in target:
        t = ticker.get(pid)
        if not t: continue
        try:
            last = float(t["c"][0]); o = float(t["o"])
            high = float(t["h"][1]); low = float(t["l"][1])
            vol = float(t["v"][1]); vwap = float(t["p"][1])
            trades = int(t["t"][1])
            chg = ((last - o) / o * 100) if o else 0
            volat = ((high - low) / low * 100) if low else 0
            vol_usd = vol * vwap
            if vol_usd < min_volume: continue
            rows.append({
                "pair": pid, "wsname": wsname, "base": base, "quote": q,
                "price": last, "change_24h_pct": round(chg, 3),
                "volatility_pct": round(volat, 3),
                "volume_24h": round(vol, 4),
                "volume_24h_usd": round(vol_usd, 2),
                "vwap": vwap, "trades_24h": trades,
                "high_24h": high, "low_24h": low,
                "momentum": round(chg, 3),
            })
        except (KeyError, ValueError, IndexError):
            continue
    keys = {"volume": "volume_24h_usd", "volatility": "volatility_pct",
            "change": "change_24h_pct", "momentum": "momentum", "trades": "trades_24h"}
    sk = keys.get(sort_by, "volume_24h_usd")
    rows.sort(key=lambda x: x[sk], reverse=True)
    return {"results": rows[:limit], "total": len(rows)}


# ─────────────────────── Kraken: trading (private) ───────────────────────
@api_router.get("/trading/balance")
async def trading_balance(sub: str = Depends(require_auth)):
    res = await kraken.private("Balance")
    return {"balances": [{"asset": k, "balance": float(v)} for k, v in res.items() if float(v) > 0]}

@api_router.post("/trading/order")
async def trading_order(payload: OrderReq, sub: str = Depends(require_auth)):
    data = {"pair": payload.pair, "type": payload.type,
            "ordertype": payload.ordertype, "volume": payload.volume}
    if payload.price and payload.ordertype != "market":
        data["price"] = payload.price
    if payload.leverage:
        data["leverage"] = payload.leverage
    if payload.validate_only:
        data["validate"] = "true"
    res = await kraken.private("AddOrder", data)
    await db.trades_log.insert_one({"type": "manual", "request": data, "response": res,
                                    "created_at": datetime.now(timezone.utc).isoformat()})
    await db.logs.insert_one({"ts": datetime.now(timezone.utc).isoformat(), "level": "INFO",
                              "message": f"Order {payload.type} {payload.pair} vol={payload.volume} validated={payload.validate_only}"})
    return res

@api_router.get("/trading/orders/open")
async def trading_open(sub: str = Depends(require_auth)):
    return await kraken.private("OpenOrders")

@api_router.get("/trading/orders/closed")
async def trading_closed(sub: str = Depends(require_auth)):
    return await kraken.private("ClosedOrders")

@api_router.post("/trading/cancel/{txid}")
async def trading_cancel(txid: str, sub: str = Depends(require_auth)):
    return await kraken.private("CancelOrder", {"txid": txid})


# ─────────────────────── Alerts CRUD ───────────────────────
def _alert_doc(a: dict) -> dict:
    return {"id": str(a.get("_id")), "pair": a["pair"], "condition": a["condition"],
            "value": a["value"], "note": a.get("note", ""),
            "enabled": a.get("enabled", True), "triggered": a.get("triggered", False),
            "triggered_at": a.get("triggered_at"), "triggered_price": a.get("triggered_price"),
            "created_at": a.get("created_at")}

@api_router.get("/alerts")
async def alerts_list(sub: str = Depends(require_auth)):
    cur = db.alerts.find({}).sort("created_at", -1)
    return [_alert_doc(a) async for a in cur]

@api_router.post("/alerts")
async def alerts_create(payload: AlertReq, sub: str = Depends(require_auth)):
    doc = payload.model_dump()
    doc.update({"triggered": False, "triggered_at": None,
                "created_at": datetime.now(timezone.utc).isoformat()})
    res = await db.alerts.insert_one(doc)
    doc["_id"] = res.inserted_id
    return _alert_doc(doc)

@api_router.delete("/alerts/{alert_id}")
async def alerts_delete(alert_id: str, sub: str = Depends(require_auth)):
    from bson import ObjectId
    res = await db.alerts.delete_one({"_id": ObjectId(alert_id)})
    if res.deleted_count == 0:
        raise HTTPException(404, "Alert not found")
    return {"ok": True}


# ─────────────────────── LLM (mock fallback) ───────────────────────
MOCK_OPENROUTER_MODELS = [
    {"id": "openai/gpt-4o-mini", "name": "GPT-4o Mini", "context_length": 128000,
     "pricing": {"prompt": "0.00000015", "completion": "0.0000006"}},
    {"id": "openai/gpt-4o", "name": "GPT-4o", "context_length": 128000,
     "pricing": {"prompt": "0.0000025", "completion": "0.00001"}},
    {"id": "anthropic/claude-3.5-sonnet", "name": "Claude 3.5 Sonnet", "context_length": 200000,
     "pricing": {"prompt": "0.000003", "completion": "0.000015"}},
    {"id": "anthropic/claude-3.5-haiku", "name": "Claude 3.5 Haiku", "context_length": 200000,
     "pricing": {"prompt": "0.0000008", "completion": "0.000004"}},
    {"id": "meta-llama/llama-3.1-70b-instruct", "name": "Llama 3.1 70B", "context_length": 131072,
     "pricing": {"prompt": "0.00000052", "completion": "0.00000075"}},
    {"id": "google/gemini-2.0-flash-exp:free", "name": "Gemini 2.0 Flash (free)", "context_length": 1000000,
     "pricing": {"prompt": "0", "completion": "0"}},
    {"id": "mistralai/mistral-7b-instruct:free", "name": "Mistral 7B (free)", "context_length": 32768,
     "pricing": {"prompt": "0", "completion": "0"}},
]

async def _current_llm_config() -> Dict[str, str]:
    cfg = await db.config.find_one({"_id": "kt"}) or {"values": {}}
    return cfg.get("values", {})

def _openrouter_headers(api_key: str) -> Dict[str, str]:
    return {"Authorization": f"Bearer {api_key}", "HTTP-Referer": HEROKU_APP_URL,
            "X-Title": "OpenClawKT Dashboard", "Content-Type": "application/json"}

@api_router.get("/llm/openrouter/models")
async def openrouter_models(sub: str = Depends(require_auth)):
    cfg = await _current_llm_config()
    api_key = cfg.get("OPENROUTER_API_KEY") or os.environ.get("OPENROUTER_API_KEY", "")
    base = cfg.get("OPENROUTER_BASE_URL") or OPENROUTER_BASE_URL
    if not api_key:
        return {"source": "mock", "data": MOCK_OPENROUTER_MODELS}
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get(f"{base}/models", headers=_openrouter_headers(api_key))
            r.raise_for_status()
            data = r.json().get("data", [])
            slim = [{"id": m.get("id"), "name": m.get("name", m.get("id")),
                     "context_length": m.get("context_length"), "pricing": m.get("pricing")} for m in data]
            return {"source": "live", "data": slim}
    except Exception as e:
        logger.warning(f"openrouter models fetch failed: {e}")
        return {"source": "mock", "data": MOCK_OPENROUTER_MODELS, "error": str(e)}

@api_router.get("/llm/lmstudio/models")
async def lmstudio_models(sub: str = Depends(require_auth)):
    cfg = await _current_llm_config()
    url = cfg.get("LMSTUDIO_URL") or os.environ.get("LMSTUDIO_URL", "")
    if not url:
        return {"source": "mock", "data": []}
    try:
        async with httpx.AsyncClient(timeout=5) as c:
            r = await c.get(f"{url.rstrip('/')}/v1/models")
            r.raise_for_status()
            return {"source": "live", "data": r.json().get("data", [])}
    except Exception as e:
        return {"source": "mock", "data": [
            {"id": "local/llama-3.1-8b-instruct", "object": "model"},
            {"id": "local/qwen2.5-7b-instruct", "object": "model"},
        ], "error": str(e)}

async def _ping(url: str) -> Optional[int]:
    t0 = time.time()
    try:
        async with httpx.AsyncClient(timeout=3) as c:
            await c.get(url)
        return int((time.time() - t0) * 1000)
    except Exception:
        return None

@api_router.get("/llm/ping")
async def llm_ping(sub: str = Depends(require_auth)):
    cfg = await _current_llm_config()
    or_base = cfg.get("OPENROUTER_BASE_URL") or OPENROUTER_BASE_URL
    ls = cfg.get("LMSTUDIO_URL") or os.environ.get("LMSTUDIO_URL", "")
    return {"openrouter_ms": await _ping(or_base),
            "lmstudio_ms": await _ping(f"{ls.rstrip('/')}/v1/models") if ls else None}

@api_router.post("/llm/openrouter/query")
async def openrouter_query(req: LLMQueryReq, sub: str = Depends(require_auth)):
    cfg = await _current_llm_config()
    api_key = cfg.get("OPENROUTER_API_KEY") or os.environ.get("OPENROUTER_API_KEY", "")
    base = cfg.get("OPENROUTER_BASE_URL") or OPENROUTER_BASE_URL
    if not api_key:
        return {"provider": "openrouter", "mocked": True,
                "content": f"[MOCK openrouter {req.model}] BTC/USD shows bullish bias, conf 0.72."}
    payload = {"model": req.model, "messages": req.messages,
               "temperature": req.temperature, "max_tokens": req.max_tokens}
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.post(f"{base}/chat/completions", headers=_openrouter_headers(api_key), json=payload)
        r.raise_for_status()
        data = r.json()
        return {"provider": "openrouter", "mocked": False,
                "content": data["choices"][0]["message"]["content"],
                "usage": data.get("usage"), "model": data.get("model")}

@api_router.post("/llm/lmstudio/query")
async def lmstudio_query(req: LLMQueryReq, sub: str = Depends(require_auth)):
    cfg = await _current_llm_config()
    url = cfg.get("LMSTUDIO_URL") or os.environ.get("LMSTUDIO_URL", "")
    if not url:
        return {"provider": "lmstudio", "mocked": True,
                "content": f"[MOCK lmstudio {req.model}] SELL bias 0.68."}
    payload = {"model": req.model, "messages": req.messages,
               "temperature": req.temperature, "max_tokens": req.max_tokens}
    try:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(f"{url.rstrip('/')}/v1/chat/completions", json=payload)
            r.raise_for_status()
            data = r.json()
            return {"provider": "lmstudio", "mocked": False,
                    "content": data["choices"][0]["message"]["content"],
                    "usage": data.get("usage"), "model": data.get("model")}
    except Exception as e:
        return {"provider": "lmstudio", "mocked": True, "error": str(e),
                "content": f"[MOCK lmstudio {req.model}] (server unreachable)"}

@api_router.post("/llm/query")
async def llm_query_unified(req: LLMQueryReq, sub: str = Depends(require_auth)):
    cfg = await _current_llm_config()
    provider = (req.provider or cfg.get("LLM_PROVIDER") or "openrouter").lower()
    try:
        return await (lmstudio_query(req, sub) if provider == "lmstudio" else openrouter_query(req, sub))
    except Exception as e:
        logger.warning(f"Primary LLM {provider} failed: {e}")
        return await (openrouter_query(req, sub) if provider == "lmstudio" else lmstudio_query(req, sub))


# ─────────────────────── Register & CORS ───────────────────────
app.include_router(api_router)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)
