import { offlineEnv } from "./scripts/offline-env.mjs";
import { defineConfig } from "@playwright/test";

// Run the production bundle with only the upstream HTTP boundary replaced.
// Always use an isolated loopback port, irrespective of PLAYWRIGHT_BASE_URL.
const baseURL = "http://127.0.0.1:3191";
export default defineConfig({
  testDir: "./tests",
  testMatch: "provider-flow.pw.ts",
  outputDir: "test-results/providers",
  timeout: 60000,
  expect: { timeout: 12000 },
  workers: 1,
  reporter: "list",
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  use: {
    baseURL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    viewport: { width: 390, height: 840 },
  },
  webServer: {
    command:
      "node --import ./tests/provider-fixture.mjs ./node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3191",
    env: offlineEnv(),
    url: baseURL,
    reuseExistingServer: false,
    timeout: 90000,
  },
});
