import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { localProduction } from "./synthetic-server.mjs";

const cases = [
  "01-search",
  "02-week",
  "02-week-recheck",
  "03-ask",
  "04-correction",
  "05-extra",
  "06-desk",
];
function verify(expected, actual) {
  if (!actual) return ["draft"];
  const keys = Object.keys(expected).filter(
    (k) => !["evidence", "excerpt", "question", "blocks"].includes(k),
  );
  const wrong = keys.filter((k) => actual[k] !== expected[k]);
  if (expected.question && (!actual.question?.includes("인터넷") || !actual.question.endsWith("?")))
    wrong.push("question");
  if (expected.blocks) {
    const times = (blocks) =>
      blocks
        ?.map(({ kind, weekday, startMin, endMin, nextDay }) =>
          [kind, weekday, startMin, endMin, nextDay].join("/"),
        )
        .sort()
        .join(",");
    if (times(expected.blocks) !== times(actual.blocks)) wrong.push("blocks");
  }
  return wrong;
}
async function check(origin) {
  const flags = await fetch(origin + "/api/ai/capabilities", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  const cookie = flags.headers.get("set-cookie")?.split(";")[0];
  const csrf = flags.headers.get("x-jbu-csrf");
  if (!flags.ok || !cookie || !csrf || !(await flags.json()).text) throw Error("disabled");
  const selected = process.argv.slice(2);
  if (selected.some((id) => !cases.includes(id))) throw Error("invalid fixture");
  for (const id of cases.filter((id) => !selected.length || selected.includes(id))) {
    const path = id.replace("-recheck", "");
    const fixture = JSON.parse(
      readFileSync(new URL("../docs/openai/examples/" + path + ".json", import.meta.url), "utf8"),
    );
    if (fixture.kind !== "synthetic-fixture") throw Error("requires synthetic data");
    const request = { ...fixture.browserRequest, requestId: randomUUID() };
    if (id.endsWith("-recheck")) request.source.check = "independent";
    const start = Date.now();
    const response = await fetch(origin + "/api/ai/drafts", {
      method: "POST",
      headers: { origin, cookie, "x-jbu-csrf": csrf, "content-type": "application/json" },
      body: JSON.stringify(request),
      redirect: "error",
      signal: AbortSignal.timeout(36500),
    });
    const result = await response.json();
    const errors = verify(fixture.expectedPreview.draft, result.draft);
    if (result.requestId !== request.requestId || result.task !== request.task)
      errors.push("identity");
    const code = /^[A-Z_]{2,40}$/.test(result.error?.code) ? result.error.code : undefined;
    console.log(
      JSON.stringify({ id, status: response.status, elapsedMs: Date.now() - start, code, errors }),
    );
    if (!response.ok || errors.length) process.exitCode = 1;
    if ([401, 403, 429, 503].includes(response.status)) break;
  }
}
try {
  await localProduction(false, check);
} catch {
  console.error("유료 합성 검사 실패. 빌드와 서버 키 설정, 제공자 연결을 확인해 주세요.");
  process.exitCode = 1;
}
