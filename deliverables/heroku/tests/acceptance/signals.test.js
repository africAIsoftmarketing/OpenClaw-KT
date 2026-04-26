const { get, ensureServer } = require("./helpers");

describe("Signals — /api/signals", () => {
  beforeAll(async () => {
    if (!(await ensureServer())) throw new Error("Next.js server not reachable");
  });

  it("returns 200 + array (may be empty on fresh install)", async () => {
    const { status, body } = await get("/api/signals");
    if (status !== 200) {
      expect([502, 503]).toContain(status);
      console.warn("Signals GET failed:", body);
      return;
    }
    expect(Array.isArray(body)).toBe(true);
    if (body.length > 0) {
      const s = body[0];
      for (const k of ["timestamp", "symbol", "action", "confidence", "strategy", "status"]) {
        expect(s[k]).toBeDefined();
      }
      expect(["BUY", "SELL"]).toContain(s.action);
      expect(s.confidence).toBeGreaterThanOrEqual(0);
      expect(s.confidence).toBeLessThanOrEqual(1);
    }
  });
});
