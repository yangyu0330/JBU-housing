import { channel } from "node:diagnostics_channel";
import { chromium } from "@playwright/test";
import { localProduction } from "./synthetic-server.mjs";

// Run headless with synthetic silence and a two-color test canvas. Never
// request real microphone or camera access, or log transcripts or WebRTC SDP.
function setup() {
  const test = (window.__synthetic = { tracks: [], started: false, closed: false, seconds: null });
  const original = RTCPeerConnection.prototype.createDataChannel;
  RTCPeerConnection.prototype.createDataChannel = function (...args) {
    const channel = original.apply(this, args);
    test.pc = this;
    test.dc = channel;
    channel.addEventListener("message", (e) => {
      if (typeof e.data !== "string") return;
      const data = JSON.parse(e.data);
      if (data.type === "session.started") test.started = true;
      if (data.type === "session.closed") {
        test.closed = true;
        if (Number.isFinite(data.usage?.seconds)) test.seconds = data.usage.seconds;
      }
    });
    return channel;
  };
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
    value: async (req) => {
      let stream;
      if (req.audio && !req.video) {
        const ctx = new AudioContext();
        const silence = ctx.createGain();
        silence.gain.value = 0;
        const tone = ctx.createOscillator();
        const out = ctx.createMediaStreamDestination();
        tone.connect(silence).connect(out);
        tone.start();
        await ctx.resume();
        stream = out.stream;
        test.silence = { ctx, tone };
      } else if (req.video && !req.audio) {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 180;
        const paint = canvas.getContext("2d");
        let tick = false;
        test.interval = setInterval(() => {
          paint.fillStyle = (tick = !tick) ? "#365580" : "#3B5F86";
          paint.fillRect(0, 0, 320, 180);
        }, 100);
        stream = canvas.captureStream(6);
      } else throw Error("no media");
      test.tracks.push(...stream.getTracks());
      return stream;
    },
  });
}
async function check(origin) {
  const browser = await chromium.launch({
    headless: true,
    channel: "chrome",
    env: Object.fromEntries(
      Object.entries(process.env).filter(
        ([k]) => !/(KEY|SECRET|TOKEN|PASS|JBU_|DATABASE)/i.test(k),
      ),
    ),
    args: [
      "--mute-audio",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
      "--disable-background-networking",
    ],
  });
  const disconnect = process.argv.includes("--disconnect");
  const complete = channel("jbu.live.finish");
  const onFinish = ({ confirmed, seconds }) => {
    report.serverClosed = confirmed;
    report.serverSeconds = seconds;
  };
  const report = {
    disconnect,
    serverClosed: false,
    offer: 0,
    backup: 0,
    audio: false,
    video: false,
    tracksEnded: false,
    closed: false,
  };
  complete.subscribe(onFinish);
  let stage = "init";
  try {
    const page = await browser.newPage({
      locale: "ko-KR",
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
    });
    await page.addInitScript(setup);
    page.setDefaultTimeout(15000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
    page.on("response", (res) => {
      const path = new URL(res.url()).pathname;
      if (path === "/api/ai/visits") report.offer = res.status();
      if (path === "/api/ai/visits/stop") report.backup = res.status();
    });
    const button = (name) => page.getByRole("button", { name, exact: true }).last();
    const consent = (label) => page.getByRole("checkbox", { name: label }).last().check();
    stage = "load";
    await page.goto(origin);
    await page
      .locator(".stats")
      .getByText(/1,721건/)
      .first()
      .waitFor({ state: "attached" });
    await button("AI로 자취방 고르기").click();
    await button("방 두 곳으로 한 주 체험").click();
    await button("방 보러 가기").click();
    stage = "permission";
    if (!(await button("음성 안내 시작").isDisabled())) throw Error();
    await consent(/음성 전송에 동의/);
    await button("음성 안내 시작").click();
    stage = "handshake";
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline && !(await page.evaluate(() => window.__synthetic.started))) {
      if (report.offer >= 400) throw Error();
      await page.waitForTimeout(150);
    }
    if (!(await page.evaluate(() => window.__synthetic.started))) throw Error();
    stage = "video";
    await consent(/영상 공유에도 동의/);
    await button("카메라 켜기").click();
    await button("카메라 끄기").waitFor();
    for (let i = 0; i < 20; i++) {
      const sent = await page.evaluate(async () => {
        const stats = await window.__synthetic.pc.getStats();
        return [...stats.values()]
          .filter((x) => x.type === "outbound-rtp" && x.bytesSent > 0)
          .map((x) => x.kind);
      });
      report.audio = sent.includes("audio");
      report.video = sent.includes("video");
      if (report.audio && report.video) break;
      await page.waitForTimeout(200);
    }
    stage = "stop";
    const stopping = Date.now();
    if (disconnect) await page.evaluate(() => window.__synthetic.dc.close());
    else await button("종료").click();
    await page.waitForFunction(
      () =>
        window.__synthetic.tracks.length === 2 &&
        window.__synthetic.tracks.every((t) => t.readyState === "ended"),
    );
    report.tracksEnded = true;
    report.stoppedWithinMs = Date.now() - stopping;
    if (!disconnect)
      await page.waitForFunction(() => window.__synthetic.closed, null, { timeout: 6000 });
    for (let n = 0; n < 60 && !report.serverClosed; n++) await page.waitForTimeout(150);
    Object.assign(
      report,
      await page.evaluate(() => {
        const t = window.__synthetic;
        clearInterval(t.interval);
        t.silence.tone.stop();
        void t.silence.ctx.close();
        return { closed: t.closed, seconds: t.seconds };
      }),
    );
    await page.waitForTimeout(500);
    if (
      !report.audio ||
      !report.video ||
      (!disconnect && !report.closed) ||
      !report.serverClosed ||
      report.offer !== 201 ||
      report.backup !== 202
    )
      throw Error();
    stage = "passed";
  } catch {
    process.exitCode = 1;
  } finally {
    complete.unsubscribe(onFinish);
    await browser.close();
    console.log(JSON.stringify({ stage, ...report }));
  }
}
try {
  await localProduction(true, check);
} catch {
  console.error("검사 중단. 로컬 빌드, Chrome 및 테스트 설정을 확인해 주세요.");
  process.exitCode = 1;
}
