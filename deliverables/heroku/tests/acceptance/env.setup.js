// Load test-only environment variables before Jest starts individual suites.
const fs = require("fs");
const path = require("path");

const envFile = path.resolve(__dirname, "../../.env.test");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.trim().match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

// Sensible defaults so tests don't mutate real production config
process.env.BASE_URL = process.env.BASE_URL || "http://localhost:3000";
process.env.DASHBOARD_PASSWORD = process.env.DASHBOARD_PASSWORD || "openclaw2026";
