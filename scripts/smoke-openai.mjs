import { readFileSync } from "node:fs";
import { localProduction, draftClient } from "./synthetic-server.mjs";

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
  const client = await draftClient(origin);
  const selected = process.argv.slice(2);
  if (selected.some((id) => !cases.includes(id))) throw Error("invalid fixture");
  for (const id of cases.filter((id) => !selected.length || selected.includes(id))) {
    const path = id.replace("-recheck", "");
    const fixture = JSON.parse(
      readFileSync(new URL("../docs/openai/examples/" + path + ".json", import.meta.url), "utf8"),
    );
    if (fixture.kind !== "synthetic-fixture") throw Error("requires synthetic data");
    const request = fixture.browserRequest;
    if (id.endsWith("-recheck")) request.source.check = "independent";
    const { status, draft, code, elapsedMs, identity } = await client(request);
    const errors = verify(fixture.expectedPreview.draft, draft);
    if (!identity) errors.push("identity");
    console.log(JSON.stringify({ id, status, elapsedMs, code, errors }));
    if (status !== 200 || errors.length) process.exitCode = 1;
    if ([401, 403, 429, 503].includes(status)) break;
  }
}
try {
  await localProduction(false, check);
} catch {
  console.error("유료 합성 검사 실패. 빌드와 서버 키 설정, 제공자 연결을 확인해 주세요.");
  process.exitCode = 1;
}
