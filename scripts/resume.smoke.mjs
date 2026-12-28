import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { toggleSound } from "./smoke-helpers.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const url = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const output = resolve(process.env.SMOKE_OUT || "output/child-led");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const p = await browser.newPage({
  viewport: { width: 360, height: 640 },
  hasTouch: true,
});
p.setDefaultTimeout(14000);
const errors = [];
p.on("pageerror", (error) => errors.push(error.message));
const btn = (name) => p.getByRole("button", { name, exact: true });
const tap = (name) => btn(name).tap();
const shot = (name) => p.screenshot({ path: resolve(output, name + ".png") });
const progress = () =>
  p.evaluate(() => JSON.parse(localStorage.getItem("little-hanzi-garden:v3")));
const options = () =>
  p.locator(".journey-options .journey-tile").allTextContents();
try {
  await p.goto(url);
  await tap("家长专区");
  await tap("回花园");
  await tap("和小兔一起玩");
  await tap("开口跟读");
  assert.equal(await btn("检测音量").count(), 0);
  await tap("读好了");
  await tap("听日的读音");
  await p.waitForTimeout(4200);
  assert.equal(await btn("动手玩").count(), 1);
  await tap("动手玩");
  const board = btn("点亮第1笔");
  await board.waitFor();
  await p.waitForTimeout(500);
  const point = await board
    .locator(".stroke-sandbox-firefly > circle")
    .first()
    .boundingBox();
  await p.touchscreen.tap(
    point.x + point.width / 2,
    point.y + point.height / 2,
  );
  await btn("点亮第2笔").waitFor();
  const round = (await progress()).daily.round;
  await p.reload();
  await tap("继续玩");
  await btn("点亮第2笔").waitFor();
  await tap("这次先跳过");
  await tap("动手玩");
  await tap("这次先跳过");
  await tap("答案水");
  const order = await options();
  await p.locator(".journey-tile.suggested").waitFor();
  assert.equal(await p.locator(".rabbit-sample strong").innerText(), "日");
  assert.deepEqual(order, await options());
  await shot("first-error");
  await tap("暂停");
  await tap("回花园");
  await btn("继续玩").waitFor();
  await shot("resume");
  await p.reload();
  await tap("继续玩");
  await p.locator(".rabbit-sample").waitFor();
  assert(await btn("答案水").isDisabled());
  assert.deepEqual(order, await options());
  await tap("答案日");
  // 在 0.9 秒反馈结束之前强制重载，必须直接进入下一题。
  await p.reload();
  const stored = await progress();
  assert.equal(stored.daily.round.id, round.id);
  assert.equal(stored.daily.round.index, 5);
  assert.equal(stored.learning.progress.ri.incorrectCount, 1);
  assert.equal(stored.learning.progress.ri.assistedCount, 1);
  assert.equal(stored.learning.progress.ri.independentCount, 0);
  await tap("继续玩");
  await btn("答案水").waitFor();
  assert.equal(
    await p.locator(".journey-progress").getAttribute("aria-valuenow"),
    "6",
  );
  await tap("听怎么玩");
  await tap("听怎么玩");
  await p.locator(".rabbit-sample").waitFor();
  await p.reload();
  await tap("继续玩");
  await p.locator(".rabbit-sample").waitFor();
  assert(
    await btn("答案水").evaluate((b) => b.classList.contains("suggested")),
  );
  await tap("答案水");
  await tap("玩好了");
  await btn("再玩一轮").waitFor();
  const done = await progress();
  assert.equal(done.learning.sessions, 1);
  assert.equal(done.learning.progress.shui.lastResult, "assisted");
  assert.equal(done.learning.progress.shui.history.at(-1).assistance, "sample");
  assert.equal(done.learning.progress.shui.incorrectCount, 0);
  assert.deepEqual(done.daily.done, ["ri", "shui"]);
  await toggleSound(p);
  await tap("再玩一轮");
  await btn("动手玩").waitFor();
  await p.waitForTimeout(3000);
  await tap("动手玩");
  await tap("这次先跳过");
  if (await btn("动手玩").count()) await tap("动手玩");
  await tap("这次先跳过");
  await p.locator(".rabbit-sample").waitFor();
  await p.waitForTimeout(500);
  await shot("silent");
  assert.deepEqual(errors, []);
  console.log("断点、重载、答错、主动求助、未浇水直接回家和无声样字通过");
} catch (error) {
  await shot("resume-error");
  console.error(
    errors,
    await p.locator("body").innerText(),
    (await progress())?.daily,
  );
  throw error;
} finally {
  await browser.close();
}
