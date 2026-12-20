import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

// Each browser exercises four transit requests. Start a fresh loopback server
// per run so the local six-per-minute limit is tested with independent state.
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
for (const browser of ["chromium", "firefox", "webkit"]) {
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "test",
      "--config=playwright.providers.config.ts",
      "--browser=" + browser,
      "--output=test-results/providers/" + browser,
      ...process.argv.slice(2),
    ],
    { stdio: "inherit" },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
