import { defineConfig } from "@playwright/test";
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3190";
export default defineConfig({
  testDir: "./e2e",
  outputDir: "test-results/playwright",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  workers: 3,
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    viewport: { width: 390, height: 840 },
    actionTimeout: 8_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run start -- --hostname 127.0.0.1 --port 3190",
        env: {
          JBU_ROOM_FEED: "off",
          JBU_PUBLIC_FEED: "off",
          JBU_ROUTE_FEED: "off",
          GBIS_SERVICE_KEY: "",
        },
        url: baseURL,
        reuseExistingServer: false,
        timeout: 90000,
      },
});
