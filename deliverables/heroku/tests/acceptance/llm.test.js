const { get, post, ensureServer } = require("./helpers");

const skipIfNoOpenrouter = process.env.OPENROUTER_API_KEY ? describe : describe.skip;
const skipIfNoLmstudio = process.env.LMSTUDIO_URL ? describe : describe.skip;

describe("LLM — OpenRouter", () => {
  beforeAll(async () => { if (!(await ensureServer())) throw new Error("server unreachable"); });

  it("GET /api/llm/openrouter/models: returns real data OR explicit 503 when key missing", async () => {
    const { status, body } = await get("/api/llm/openrouter/models");
    if (!process.env.OPENROUTER_API_KEY) {
      expect(status).toBe(503);
      expect(body.error).toMatch(/OPENROUTER_API_KEY/);
      return;
    }
    expect(status).toBe(200);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data[0].id).toBeDefined();
    // Must be a REAL OpenRouter model id (contains "/")
    expect(body.data[0].id).toMatch(/\//);
  });

  skipIfNoOpenrouter("with OPENROUTER_API_KEY set", () => {
    it("POST /api/llm/openrouter/query returns a real completion", async () => {
      const { status, body } = await post("/api/llm/openrouter/query", {
        model: "openai/gpt-4o-mini",
        messages: [{ role: "user", content: "Reply with only the word: ping" }],
        max_tokens: 10,
      });
      expect(status).toBe(200);
      expect(body.provider).toBe("openrouter");
      expect(typeof body.content).toBe("string");
      expect(body.content.length).toBeGreaterThan(0);
    }, 30000);
  });
});

describe("LLM — LMStudio", () => {
  beforeAll(async () => { if (!(await ensureServer())) throw new Error("server unreachable"); });

  it("GET /api/llm/lmstudio/models: returns real data OR explicit 503 when URL missing", async () => {
    const { status, body } = await get("/api/llm/lmstudio/models");
    if (!process.env.LMSTUDIO_URL) {
      expect(status).toBe(503);
      expect(body.error).toMatch(/LMSTUDIO_URL/);
      return;
    }
    expect([200, 502]).toContain(status); // 502 acceptable if server unreachable
    if (status === 200) expect(Array.isArray(body.data)).toBe(true);
  });

  skipIfNoLmstudio("with LMSTUDIO_URL set", () => {
    it("POST /api/llm/lmstudio/query returns a real completion or clear error", async () => {
      const { status, body } = await post("/api/llm/lmstudio/query", {
        model: "local",
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 10,
      });
      expect([200, 502]).toContain(status);
      if (status === 200) expect(body.provider).toBe("lmstudio");
      else expect(body.error).toBeDefined();
    }, 30000);
  });
});
