import { defineConfig } from "@playwright/test";
import { browserOptions } from "./scripts/browser-options.mjs";
const https = process.env.AGENT_TEST_HTTPS === "1";
const baseURL = https ? "https://localhost:3210" : "http://localhost:3210";
export default defineConfig({
  testDir: "tests",
  testIgnore: [
    "**/abscissa-signup.spec.mjs",
    "**/hosted-recovery.spec.mjs",
    ...(https ? [] : ["**/partner.spec.mjs"]),
    ...(process.env.AGENT_TEST_NEXT === "1"
      ? []
      : ["**/next-consumer.spec.mjs"]),
  ],
  testMatch: "**/*.spec.{ts,mjs}",
  timeout: 30000,
  workers: 1,
  reporter: "list",
  use: {
    channel: "chromium",
    baseURL,
    launchOptions: browserOptions(),
    trace: "off",
    video: "off",
  },
  webServer: {
    env: { AGENT_TEST_DB: "1" },
    command: https
      ? "node tests/worker-console.mjs"
      : process.env.AGENT_TEST_WORKER === "1"
        ? "npm run preview:worker -w @agent/web"
        : "npm run start -w @agent/web -- --hostname 127.0.0.1 --port 3210",
    url: https ? baseURL : "http://127.0.0.1:3210",
    reuseExistingServer: false,
  },
});
