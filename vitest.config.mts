import { offlineEnv } from "./scripts/offline-env.mjs";
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  envDir: false,
  test: {
    include: ["tests/**/*.test.ts"],
    env: {
      ...offlineEnv(),
      // External sources are only exercised via explicit shell opt-ins.
      JBU_HOUSING_SMOKE: process.env.JBU_HOUSING_SMOKE === "1" ? "1" : "0",
      JBU_ROUTE_SMOKE: process.env.JBU_ROUTE_SMOKE === "1" ? "1" : "0",
    },
  },
});
