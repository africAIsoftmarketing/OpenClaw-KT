const { get, post, ensureServer } = require("./helpers");

describe("Bot — /api/bots/*", () => {
  beforeAll(async () => {
    if (!(await ensureServer())) throw new Error("Next.js server not reachable");
  });

  it("GET /api/bots/status returns kt ∈ {active,inactive}", async () => {
    const { status, body } = await get("/api/bots/status");
    if (status !== 200) {
      console.warn("Droplet unreachable during bot status:", body);
      expect([502, 503]).toContain(status);
      expect(body.error).toBeDefined();
      return;
    }
    expect(status).toBe(200);
    expect(["active", "inactive"]).toContain(body.kt);
    expect(typeof body.running).toBe("boolean");
    expect(body.active_llm_provider).toBeDefined();
  });

  it("POST /api/bots/kt/start returns { status: 'started' }", async () => {
    const { status, body } = await post("/api/bots/kt/start");
    if (status !== 200) {
      expect([502, 503]).toContain(status);
      console.warn("Start failed:", body);
      return;
    }
    expect(body.status).toBe("started");
  });

  it("POST /api/bots/kt/stop returns { status: 'stopped' }", async () => {
    const { status, body } = await post("/api/bots/kt/stop");
    if (status !== 200) {
      expect([502, 503]).toContain(status);
      console.warn("Stop failed:", body);
      return;
    }
    expect(body.status).toBe("stopped");
  });

  it("bot status reflects stopped state after stop()", async () => {
    await post("/api/bots/kt/stop");
    const { status, body } = await get("/api/bots/status");
    if (status !== 200) return; // droplet offline — acceptable
    expect(body.kt).toBe("inactive");
    expect(body.running).toBe(false);
  });
});
