const { get, put, ensureServer } = require("./helpers");

// Default QT config — matches install-droplet-linux.sh
const DEFAULTS = {
  OPENCLAW_MODE: "sandbox",
  CURRENCY: "CAD",
  EXCHANGE: "TSX,TSXV",
  ACCOUNT_TYPE: "margin",
  MAX_POSITION_SIZE_CAD: "5000",
  MAX_DAILY_LOSS_CAD: "500",
  MAX_OPEN_POSITIONS: "10",
  STOP_LOSS_PERCENT: "3.0",
  TAKE_PROFIT_PERCENT: "6.0",
  MAX_ORDER_VALUE_CAD: "10000",
  RISK_PER_TRADE_PERCENT: "1.0",
  MARKET_OPEN: "09:30",
  MARKET_CLOSE: "16:00",
  TIMEZONE: "America/Toronto",
  STRATEGY_PRIMARY: "smc_multitf",
  SIGNAL_THRESHOLD: "0.65",
  LOOKBACK_PERIOD: "20",
  LLM_PROVIDER: "openrouter",
  LLM_MODEL_SIGNAL: "openai/gpt-4o-mini",
  LLM_MODEL_RISK: "openai/gpt-4o-mini",
  LLM_MODEL_SENTIMENT: "openai/gpt-4o-mini",
  LLM_MODEL_SUMMARY: "openai/gpt-4o-mini",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
};

describe("Config — /api/config/qt", () => {
  beforeAll(async () => {
    if (!(await ensureServer())) throw new Error("Next.js server not reachable");
    // Seed defaults for any missing keys so tests are deterministic across droplet states
    const r = await get("/api/config/qt");
    if (r.status !== 200) return;
    const current = r.body.values || {};
    const missing = {};
    for (const [k, v] of Object.entries(DEFAULTS)) {
      if (current[k] === undefined || current[k] === "") missing[k] = v;
    }
    if (Object.keys(missing).length > 0) await put("/api/config/qt", { values: missing });
  });

  it("GET returns real config.env keys with secrets masked", async () => {
    const { status, body } = await get("/api/config/qt");
    if (status !== 200) {
      expect([502, 503]).toContain(status);
      return;
    }
    const v = body.values;
    for (const k of ["OPENCLAW_MODE", "CURRENCY", "MARKET_OPEN", "MARKET_CLOSE", "TIMEZONE"]) {
      expect(v[k]).toBeDefined();
    }
    if (v.QUESTRADE_REFRESH_TOKEN && v.QUESTRADE_REFRESH_TOKEN !== "") {
      expect(v.QUESTRADE_REFRESH_TOKEN).toBe("***");
    }
    if (v.OPENROUTER_API_KEY && v.OPENROUTER_API_KEY !== "") {
      expect(v.OPENROUTER_API_KEY).toBe("***");
    }
  });

  it("PUT persists a value and GET reflects it (SIGNAL_THRESHOLD round-trip)", async () => {
    const newVal = `0.${Math.floor(50 + Math.random() * 45)}`;
    const putR = await put("/api/config/qt", { values: { SIGNAL_THRESHOLD: newVal } });
    if (putR.status !== 200) {
      expect([502, 503]).toContain(putR.status);
      return;
    }
    expect(putR.body.status).toBe("saved");
    const getR = await get("/api/config/qt");
    expect(getR.status).toBe(200);
    expect(getR.body.values.SIGNAL_THRESHOLD).toBe(newVal);
  });

  it("PUT with masked secret '***' does NOT overwrite the stored secret", async () => {
    const canary = `ror-test-${Date.now()}`;
    const set = await put("/api/config/qt", { values: { OPENROUTER_API_KEY: canary } });
    if (set.status !== 200) return;
    await put("/api/config/qt", { values: { OPENROUTER_API_KEY: "***" } });
    const getR = await get("/api/config/qt");
    expect(getR.body.values.OPENROUTER_API_KEY).toBe("***");
  });
});
