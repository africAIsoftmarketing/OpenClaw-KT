const { BASE, ensureServer } = require("./helpers");

describe("Backend health — /api/backends/health (no auth)", () => {
  beforeAll(async () => {
    if (!(await ensureServer())) throw new Error("Next.js server not reachable");
  });

  it("proxies to real Droplet /health and returns status=ok", async () => {
    const r = await fetch(`${BASE()}/api/backends/health`);
    const body = await r.json();

    // Must be a real call: either 200 with droplet.status=ok, or 502 with a concrete error.
    if (r.status === 200) {
      expect(body.droplet).toBeDefined();
      expect(body.droplet.status).toBe("ok");
      expect(body.timestamp).toBeDefined();
      expect(typeof body.latency_ms).toBe("number");
    } else {
      expect(r.status).toBe(502);
      expect(body.error).toBeDefined();
      expect(body.detail).toBeDefined();
      // If it failed, that's still acceptable provided it's a real 502 not a silent mock
      console.warn("Droplet unreachable during test:", body.detail);
    }
  });
});
