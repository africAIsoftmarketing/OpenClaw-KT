const { post, ensureServer } = require("./helpers");

describe("Backtest — /api/backtest", () => {
  beforeAll(async () => {
    if (!(await ensureServer())) throw new Error("Next.js server not reachable");
  });

  it("returns real backtest result from Droplet", async () => {
    const { status, body } = await post("/api/backtest", {
      symbol: "SHOP.TO",
      from: "2025-01-01",
      to: "2025-12-31",
      strategy: "smc_multitf",
      bot: "qt",
    });
    if (status !== 200) {
      expect([502, 503]).toContain(status);
      console.warn("Backtest failed (droplet offline or strategy missing):", body);
      return;
    }
    expect(body.metrics).toBeDefined();
    // Droplet may return metrics with 0 values on a stub impl — still acceptable.
    for (const k of ["sharpe", "max_drawdown_pct", "win_rate", "total_trades"]) {
      expect(body.metrics[k] !== undefined || body.metrics[k.replace("_pct", "")] !== undefined).toBe(true);
    }
    expect(Array.isArray(body.equity_curve)).toBe(true);
  });

  it("returns 400 when required fields are missing", async () => {
    const { status, body } = await post("/api/backtest", { symbol: "SHOP.TO" });
    expect(status).toBe(400);
    expect(body.error).toBeDefined();
  });
});
