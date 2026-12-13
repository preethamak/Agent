import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.{ts,mjs}",
  timeout: 30000,
  workers: 1,
  reporter: "list",
  use: {
    channel: "chromium",
    baseURL: "http://localhost:3210",
    trace: "off",
    video: "off",
  },
  webServer: {
    env: { AGENT_TEST_DB: "1" },
    command: "npm run start -w @agent/web -- --hostname 127.0.0.1 --port 3210",
    url: "http://127.0.0.1:3210",
    reuseExistingServer: false,
  },
});
