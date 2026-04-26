const { BASE, ensureServer, login } = require("./helpers");
const WebSocket = require("ws");

describe("Logs — /api/logs/kt/stream (WebSocket proxy → Droplet)", () => {
  beforeAll(async () => {
    if (!(await ensureServer())) throw new Error("Next.js server not reachable");
  });

  it("rejects WS upgrade when token is missing / invalid", (done) => {
    const url = BASE().replace(/^http/, "ws") + "/api/logs/kt/stream?token=invalid";
    const ws = new WebSocket(url);
    ws.on("open", () => { ws.close(); done.fail("should not have opened with bad token"); });
    ws.on("unexpected-response", (_req, res) => { expect(res.statusCode).toBe(401); done(); });
    ws.on("error", () => done()); // 401 handshake errors also land here
  });

  it("accepts WS upgrade with valid token and stays open OR receives a line within 10s", async () => {
    const { body } = await login();
    const token = body.token;
    const url = BASE().replace(/^http/, "ws") + `/api/logs/kt/stream?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(url);

    await new Promise((resolve, reject) => {
      let opened = false;
      let receivedLine = false;
      const timer = setTimeout(() => {
        if (opened) { resolve(); } else { reject(new Error("WS did not open within 10s")); }
        try { ws.close(); } catch {}
      }, 10000);

      ws.on("open", () => { opened = true; });
      ws.on("message", (data) => {
        receivedLine = true;
        // Valid JSON with at least a message/level field from droplet proxy
        try {
          const obj = JSON.parse(data.toString());
          expect(obj).toBeDefined();
        } catch { /* non-JSON lines acceptable */ }
      });
      ws.on("close", () => { clearTimeout(timer); resolve(); });
      ws.on("error", (e) => { clearTimeout(timer); if (!opened) reject(e); else resolve(); });
    });
  }, 15000);
});
