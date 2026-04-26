/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  testMatch: ["**/tests/acceptance/**/*.test.js"],
  testTimeout: 30000,
  verbose: true,
  modulePathIgnorePatterns: ["<rootDir>/.next/"],
  setupFiles: ["<rootDir>/tests/acceptance/env.setup.js"],
};
