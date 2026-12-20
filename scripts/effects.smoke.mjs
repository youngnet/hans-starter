// 在隔离浏览器的花园里实播采样，检查解码缓存、出声和静音。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const { clips, revision } = JSON.parse(
  await readFile("src/data/sfx.json", "utf8"),
);
const ids = JSON.parse(await readFile("src/data/characters.json", "utf8")).map(
  (c) => c.id,
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 746 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const key = "little-hanzi-garden:v3";
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().includes("/sfx/")) requests.push(r.url());
  });
  page.setDefaultTimeout(5000);
  const tap = (name) => page.getByRole("button", { name, exact: true }).tap();
  await page.addInitScript(() => {
    window.played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      const analyser = this.context.createAnalyser();
      this.connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      const result = { offset, duration, peak: 0 };
      window.played.push(result);
      window.decoded = this.buffer;
      const timer = setInterval(() => {
        analyser.getFloatTimeDomainData(data);
        result.peak = Math.max(result.peak, ...data);
      }, 10);
      this.addEventListener(
        "ended",
        () => {
          clearInterval(timer);
          result.ended = true;
        },
        { once: true },
      );
      return start.call(this, when, offset, duration);
    };
  });
  await page.goto(process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173");
  await page.waitForFunction((k) => !!localStorage[k], key);
  await page.evaluate(
    ([k, ids]) => {
      const save = JSON.parse(localStorage[k]);
      save.learning.parentKnown = ids;
      localStorage[k] = JSON.stringify(save);
    },
    [key, ids],
  );
  await page.reload();
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith("/sfx/garden.wav?v=" + revision) && r.ok(),
    ),
    tap("逛秘密花园"),
  ]);
  for (const [spot, id] of [
    ["锦鲤池", "water"],
    ["小鸟音乐屋", "bird"],
    ["小风车", "cloth"],
    ["彩虹拱门", "chime"],
  ]) {
    const before = await page.evaluate(() => window.played.length);
    await tap(spot);
    await page.waitForFunction((i) => window.played[i]?.ended, before);
    const { offset, duration, peak } = await page.evaluate(
      (i) => window.played[i],
      before,
    );
    assert.deepEqual(
      [offset, duration],
      clips[id].map((ms) => ms / 1000),
    );
    assert(peak > 0.005, spot);
  }
  const audible = await page.evaluate((clips) => {
    const { sampleRate } = window.decoded;
    const data = window.decoded.getChannelData(0);
    return Object.values(clips).filter(([at, len]) =>
      data
        .subarray(
          Math.round((at * sampleRate) / 1000),
          Math.round(((at + len) * sampleRate) / 1000),
        )
        .some((v) => Math.abs(v) > 0.01),
    ).length;
  }, clips);
  assert.equal(audible, 20);
  await tap("关闭");
  await tap("关闭声音");
  await tap("逛秘密花园");
  await tap("小鸟音乐屋");
  assert.equal(await page.evaluate(() => window.played.length), 4);
  assert.equal(requests.length, 1);
  assert.deepEqual(errors, []);
  console.log("20 clips decoded once, 4 measured at output, muted tap silent");
} finally {
  await browser.close();
}
