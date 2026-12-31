import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: [
    "hosted-pilot.spec.mjs",
    "abscissa-signup.spec.mjs",
    "hosted-recovery.spec.mjs",
  ],
  workers: 1,
  timeout: 900000,
  reporter: "list",
  use: {
    channel: "chromium",
    baseURL: "https://agent-wine-ten-57.vercel.app",
    actionTimeout: 15000,
    navigationTimeout: 30000,
    trace: "off",
    video: "off",
    screenshot: "off",
  },
});
