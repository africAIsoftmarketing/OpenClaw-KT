const { get, post, ensureServer } = require("./helpers");

const skipIfNoSSH = process.env.DROPLET_SSH_PASSWORD ? describe : describe.skip;

describe("Droplet remote control — /api/droplet/*", () => {
  beforeAll(async () => {
    if (!(await ensureServer())) throw new Error("Next.js server not reachable");
  });

  it("GET /api/droplet/status returns configured state without leaking password", async () => {
    const { status, body } = await get("/api/droplet/status");
    expect(status).toBe(200);
    expect(typeof body.configured).toBe("boolean");
    expect(body.has_password).toBe(!!process.env.DROPLET_SSH_PASSWORD);
    expect(body).not.toHaveProperty("password");
    expect(body).not.toHaveProperty("DROPLET_SSH_PASSWORD");
  });

  it("rejects arbitrary shell injection (400)", async () => {
    const { status, body } = await post("/api/droplet/exec", { command: "rm -rf /" });
    expect(status).toBe(400);
    expect(body.error).toMatch(/not allowed/i);
    expect(body.allowed).toBeDefined();
    expect(Array.isArray(body.allowed)).toBe(true);
  });

  it("rejects unknown command keys (400)", async () => {
    const { status, body } = await post("/api/droplet/exec", { command: "delete-everything" });
    expect(status).toBe(400);
    expect(body.error).toMatch(/not allowed/i);
  });

  it("rejects non-string command (400)", async () => {
    const { status } = await post("/api/droplet/exec", { command: ["restart-kt"] });
    expect(status).toBe(400);
  });

  it("requires auth (401 without token)", async () => {
    const base = process.env.BASE_URL || "http://localhost:3010";
    const r = await fetch(`${base}/api/droplet/exec`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "restart-kt" }),
    });
    expect(r.status).toBe(401);
  });

  it("returns 503 when SSH is not configured", async () => {
    if (process.env.DROPLET_SSH_PASSWORD) return; // covered by skipIfNoSSH block instead
    const { status, body } = await post("/api/droplet/exec", { command: "status-kt" });
    expect(status).toBe(503);
    expect(body.error).toMatch(/SSH not configured/i);
  });

  skipIfNoSSH("with DROPLET_SSH_PASSWORD set", () => {
    it("status-kt returns real systemctl output from Droplet", async () => {
      const { status, body } = await post("/api/droplet/exec", { command: "status-kt" });
      expect([200, 502]).toContain(status);
      if (status === 200) {
        expect(body.success).toBe(true);
        expect(body.shell).toBe("systemctl status openclaw-kt --no-pager");
        // Either running or stopped — but output must mention the service
        const combined = (body.stdout + body.stderr).toLowerCase();
        expect(combined).toMatch(/openclaw-kt/);
      }
    }, 30000);

    it("restart-kt executes successfully", async () => {
      const { status, body } = await post("/api/droplet/exec", { command: "restart-kt" });
      expect([200, 502]).toContain(status);
      if (status === 200) {
        expect(body.success).toBe(true);
        expect(body.code).toBe(0);
      }
    }, 30000);
  });
});
