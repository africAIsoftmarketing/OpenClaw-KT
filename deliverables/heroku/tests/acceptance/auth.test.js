const { login, ensureServer } = require("./helpers");

describe("Auth — /api/auth/login", () => {
  beforeAll(async () => {
    if (!(await ensureServer())) throw new Error("Next.js server not reachable at BASE_URL. Start it with `npm start` first.");
  });

  it("returns 200 + JWT when password is correct", async () => {
    const { status, body } = await login(process.env.DASHBOARD_PASSWORD);
    expect(status).toBe(200);
    expect(typeof body.token).toBe("string");
    expect(body.token.split(".").length).toBe(3); // header.payload.signature
    expect(body.expires_in).toBeGreaterThan(0);
  });

  it("returns 401 when password is wrong", async () => {
    const { status, body } = await login("wrongpassword");
    expect(status).toBe(401);
    expect(body.error).toBeDefined();
  });

  it("returns 401 when password is missing", async () => {
    const { status } = await login("");
    expect(status).toBe(401);
  });
});
