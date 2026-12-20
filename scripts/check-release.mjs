import { spawnSync } from "node:child_process";

// Run the local release tests even when the calling shell targets a dev server.
const env = {
  ...process.env,
  NEXT_PUBLIC_KAKAO_MAP_JS_KEY: "",
  KAKAO_REST_API_KEY: "",
  ODSAY_API_KEY: "",
  OPENAI_API_KEY: "",
  JBU_AI_LIVE: "off",
  JBU_ROOM_FEED: "off",
  JBU_PUBLIC_FEED: "off",
  JBU_ROUTE_FEED: "off",
  JBU_ROUTE_SMOKE: "0",
  JBU_HOUSING_SMOKE: "0",
  GBIS_SERVICE_KEY: "",
};
delete env.PLAYWRIGHT_BASE_URL;

function run(script, ...args) {
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error("npm run check:release 명령으로 실행하세요.");
  const command = [npm, "run", script];
  if (args.length) command.push("--", ...args);
  const result = spawnSync(process.execPath, command, { env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(script + " 검사 실패");
}

function browsers(mockMap) {
  const filter = mockMap ? "--grep" : "--grep-invert";
  const mode = mockMap ? "map" : "default";
  for (const browser of ["chromium", "webkit"]) {
    run(
      "test:e2e",
      "--browser=" + browser,
      // On Windows concurrent WebKit windows can stall frame-based actionability checks.
      browser === "webkit" && process.platform === "win32" ? "--workers=1" : "--workers=2",
      filter,
      "모의 SDK",
      `--output=test-results/release/${mode}-${browser}`,
    );
  }
}

run("check");
try {
  env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY = "local-map-test";
  run("build");
  browsers(true);
} finally {
  // A public map key is embedded during next build. Never leave the mock build for a demo.
  env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY = "";
  run("build");
}
browsers(false);
run("test:providers");
