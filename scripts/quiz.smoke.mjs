// 固定操作的两字计时。所有采样都在独立的浏览器上下文里，不写入应用。
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { setupGarden, waitForSave } from "./smoke-helpers.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const out = resolve(process.env.SMOKE_OUT || "output/quiz");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const key = "little-hanzi-garden:v3";
const errors = [];
async function open() {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.addInitScript(() => {
    window.clips = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      for (const type of ["playing", "ended"]) {
        this.addEventListener(
          type,
          () => {
            window.clips.push({
              type,
              name: new URL(this.src).pathname,
              at: performance.now(),
              quiz: !!document.querySelector(".step-quiz"),
            });
          },
          { once: true },
        );
      }
      return play.call(this);
    };
  });
  await page.goto(base);
  await setupGarden(page);
  return page;
}

async function timeRound() {
  const page = await open();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const stepTimes = {};
  let start = await page.evaluate(() => performance.now());
  const stamp = async (label) => {
    const now = await page.evaluate(() => performance.now());
    stepTimes[label] = Math.round(now - start);
    start = now;
  };
  await button("和小兔一起玩").tap();
  const words = [
    ["ri", "日"],
    ["shui", "水"],
  ];
  for (const [id, char] of words) {
    await page.waitForFunction(
      (name) => window.clips.some((c) => c.type === "ended" && c.name === name),
      "/audio/stories/" + id + ".m4a",
    );
    await stamp("认" + char);
    await button("动手玩").tap();
    for (let i = 1; i <= 4; i++)
      await button("点亮第" + i + "笔").press("Enter");
    await button("继续").waitFor();
    await stamp("写" + char);
    await button("继续").tap();
  }
  for (const [id, char] of words) {
    await page.waitForFunction(
      (name) =>
        window.clips.some(
          (c) => c.quiz && c.type === "ended" && c.name === name,
        ),
      "/audio/" + id + ".m4a",
    );
    const step = await page.locator(".step-quiz").elementHandle();
    await button("答案" + char).tap();
    await step.waitForElementState("hidden");
    await stamp("听" + char);
  }
  await waitForSave(page, "learning.sessions", 1);
  const progress = await page.evaluate(
    (k) => JSON.parse(localStorage[k]).learning.progress,
    key,
  );
  const results = words.map(([id]) => progress[id].lastResult);
  assert.deepEqual(results, ["independent", "independent"]);
  const clips = await page.evaluate(() => window.clips.filter((c) => c.quiz));
  const gap =
    clips.find((c) => c.name === "/audio/ri.m4a").at -
    clips.find((c) => c.name.endsWith("/listen.m4a") && c.type === "ended").at;
  console.log({
    stepTimes,
    totalMs: Object.values(stepTimes).reduce((a, b) => a + b),
    results,
    guideToTrackMs: Math.round(gap),
  });
  await page.close();
}

async function checkChoices(count) {
  const page = await open();
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.evaluate(
    ([key, n]) => {
      const data = JSON.parse(localStorage[key]);
      Object.assign(data.settings, { pace: "steady", quizChoices: n });
      localStorage[key] = JSON.stringify(data);
    },
    [key, count],
  );
  await page.reload();
  await button("认识日").tap();
  await button("动手玩").tap();
  await button("这次先跳过").tap();
  const answers = page.locator(".step-quiz .journey-tile");
  const correct = button("答案日");
  await correct.waitFor();
  assert.equal(await answers.count(), count);
  await page.waitForFunction(() =>
    window.clips.some((c) => c.name.endsWith("/listen.m4a")),
  );
  assert(await correct.isDisabled());
  const box = await correct.boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction(() =>
    window.clips.some((c) => c.quiz && c.name === "/audio/ri.m4a"),
  );
  assert(await correct.isEnabled());
  const wrong = answers.filter({ hasNotText: "日" }).first();
  await wrong.tap();
  assert(await correct.isDisabled());
  assert.equal(await page.locator(".suggested").count(), 0);
  await page.waitForFunction(
    () =>
      window.clips.filter(
        (c) => c.quiz && c.name === "/audio/ri.m4a" && c.type === "playing",
      ).length === 2,
  );
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    const before = await correct.boundingBox();
    const minWidth = { 2: 0.34, 3: 0.26, 4: 0.19 }[count];
    assert.ok(
      before.width >= Math.min(width * minWidth, 130),
      "选项未按题型放大",
    );
    await button("看看图片提示").tap();
    const after = await correct.boundingBox();
    assert.ok(
      Math.hypot(after.x - before.x, after.y - before.y) < 1,
      "提示导致选项移动",
    );
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".journey-tile")].every((e) => {
            const r = e.getBoundingClientRect();
            return (
              r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
            );
          }),
      ),
    );
    await page.screenshot({ path: resolve(out, width + "-" + count + ".png") });
    await button("收起图片提示").tap();
  }
  await correct.tap();
  await button("浇浇水").waitFor();
  await waitForSave(page, "learning.sessions", 1);
  const p = await page.evaluate(
    (k) => JSON.parse(localStorage[k]).learning.progress.ri,
    key,
  );
  assert.deepEqual(
    [p.incorrectCount, p.assistedCount, p.independentCount],
    [1, 1, 0],
  );
  console.log(
    count +
      " 选 1，抢答未提交，首次误选后重试答对，记录 1 次错误、1 次辅助完成",
  );
  await page.close();
}
try {
  await timeRound();
  if (!process.env.QUIZ_TIMING_ONLY)
    for (const count of [2, 3, 4]) await checkChoices(count);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
