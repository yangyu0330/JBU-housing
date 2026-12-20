import { chromium } from "@playwright/test";
import { setTimeout as wait } from "node:timers/promises";
import { localProduction, draftClient } from "./synthetic-server.mjs";
import { ordinary, ambiguous, photoBlocks, score } from "../tests/fixtures/ai-evaluation.mjs";

// Render an entirely artificial Korean schedule without file access or network.
async function calendar() {
  const browser = await chromium.launch({
    env: Object.fromEntries(
      Object.entries(process.env).filter(
        ([k]) => !/(KEY|SECRET|TOKEN|PASS|JBU_|DATABASE)/i.test(k),
      ),
    ),
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 980, height: 600 },
      deviceScaleFactor: 1.5,
      serviceWorkers: "block",
    });
    await page.route("**/*", (route) => route.abort());
    await page.setContent(`<!doctype html><html lang="ko"><meta charset="utf-8">
      <style>
      main{font-family:"Malgun Gothic",sans-serif;font-size:34px;width:930px;color:#10243b;background:white;padding:14px}
      table{border-collapse:collapse;width:100%}
      td,th{border:2px solid #667f93;text-align:center;padding:18px}
      th{background:#d6e8ff}tr:last-child{background:#f9ebd9}
      </style>
      <main><table><thead><tr><th>요일</th><th>시간</th><th>일정</th></tr></thead>
      <tbody><tr><td>화요일</td><td>09:50 - 11:10</td><td>수업</td></tr>
      <tr><td>목요일</td><td>13:20 - 15:20</td><td>수업</td></tr>
      <tr><td>토요일</td><td>16:30 - 21:00</td><td>아르바이트</td></tr>
      </tbody></table></main></html>`);
    await page.evaluate(() => document.fonts.ready);
    if (!(await page.evaluate(() => document.fonts.check('34px "Malgun Gothic"'))))
      throw Error("missing font");
    const png = await page.locator("main").screenshot();
    return "data:image/png;base64," + png.toString("base64");
  } finally {
    await browser.close();
  }
}
async function run(origin) {
  const selected = process.argv.slice(2);
  const inputs = [
    ...ordinary,
    ...ambiguous,
    ...["P01", "P02"].map((id) => ({
      id,
      data: {
        task: "week",
        source: { kind: "image", ...(id === "P02" ? { check: "independent" } : {}) },
      },
      expected: photoBlocks,
    })),
  ];
  if (selected.some((id) => !inputs.some((c) => c.id === id))) throw Error("invalid fixture");
  const client = await draftClient(origin);
  let dataUrl;
  const counts = {};
  const pending = [];
  for (const item of inputs.filter((c) => !selected.length || selected.includes(c.id))) {
    if (item.data.source.kind === "image") {
      dataUrl ??= await calendar();
      item.data.source.dataUrl = dataUrl;
    }
    // Respect the session's rolling limit. Never retry a paid request.
    if (pending.length >= 12) await wait(Math.max(0, pending.shift() + 62000 - Date.now()));
    const response = await client(item.data);
    pending.push(Date.now());
    const verdict = score(item, response);
    counts[verdict] = (counts[verdict] ?? 0) + 1;
    const { status, code, elapsedMs } = response;
    console.log(JSON.stringify({ id: item.id, status, code, elapsedMs, verdict }));
    if (!["correct", "held"].includes(verdict)) process.exitCode = 1;
    if ([401, 403, 429, 503].includes(status)) break;
  }
  console.log(JSON.stringify({ counts }));
}
try {
  await localProduction(false, run);
} catch {
  console.error("유료 합성 검사 실패. 빌드와 키 설정, 브라우저 및 연결을 확인하세요.");
  process.exitCode = 1;
}
