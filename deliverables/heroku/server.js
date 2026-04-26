// Custom Next.js server with WebSocket proxy for /api/logs/kt/stream
// Enables real-time Droplet log streaming while keeping auth in Node.
const { createServer } = require("http");
const next = require("next");
const { parse } = require("url");
const { WebSocketServer, WebSocket } = require("ws");
const { jwtVerify } = require("jose");

const PORT = parseInt(process.env.PORT || "3000", 10);
const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handle = app.getRequestHandler();

const enc = new TextEncoder();
const secretKey = () => enc.encode(process.env.NEXTAUTH_SECRET || "change-me-secret");

async function verifyQueryToken(urlStr) {
  try {
    const parsed = parse(urlStr, true);
    const token = parsed.query?.token;
    if (!token) return null;
    const { payload } = await jwtVerify(token, secretKey());
    return payload;
  } catch {
    return null;
  }
}

app.prepare().then(() => {
  const server = createServer((req, res) => {
    handle(req, res, parse(req.url, true));
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", async (request, socket, head) => {
    const { pathname } = parse(request.url);
    if (pathname !== "/api/logs/kt/stream") {
      socket.destroy();
      return;
    }
    const payload = await verifyQueryToken(request.url);
    if (!payload) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (client) => {
      const dropletUrl = process.env.DROPLET_URL;
      const dropletSecret = process.env.DROPLET_SECRET;
      if (!dropletUrl || !dropletSecret) {
        client.send(JSON.stringify({ level: "ERROR", message: "DROPLET_URL or DROPLET_SECRET not configured" }));
        client.close();
        return;
      }
      const wsUrl = dropletUrl.replace(/^http/, "ws") + `/logs/kt/stream?secret=${encodeURIComponent(dropletSecret)}`;
      const upstream = new WebSocket(wsUrl);
      let alive = true;

      upstream.on("open", () => {
        client.send(JSON.stringify({ level: "INFO", message: "[ws-proxy] connected to droplet" }));
      });
      upstream.on("message", (data) => { if (alive) client.send(data.toString()); });
      upstream.on("close", () => { alive = false; try { client.close(); } catch {} });
      upstream.on("error", (e) => {
        try { client.send(JSON.stringify({ level: "ERROR", message: `[ws-proxy] upstream error: ${e.message}` })); } catch {}
        try { client.close(); } catch {}
      });
      client.on("close", () => { alive = false; try { upstream.close(); } catch {} });
    });
  });

  server.listen(PORT, () => {
    console.log(`▲ OpenClaw Dashboard listening on :${PORT} (custom server with WS proxy)`);
  });
});
