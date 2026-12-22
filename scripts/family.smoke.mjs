// 空存档实测点亮、侧滑、两份独立的设置和睡前听书。
import assert from "node:assert/strict";
import {
  setupGarden,
  openParents,
  waitForSave,
  exitActivity,
} from "./smoke-helpers.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const base = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
  });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.addInitScript(() => {
    window.heard = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => window.heard.push(new URL(this.src).pathname),
        { once: true },
      );
      return play.call(this);
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tap = (name) => button(name).tap();
  const key = "little-hanzi-garden:v3";
  await page.clock.setFixedTime(new Date(2026, 5, 15, 21));
  await page.goto(base);
  await setupGarden(page);
  await tap("认识日");
  await button("动手玩").waitFor();
  await page.goBack();
  await tap("继续玩");
  await tap("动手玩");
  for (let i = 1; i <= 4; i++) {
    const board = button("点亮第" + i + "笔");
    const point = await board
      .locator(".stroke-sandbox-firefly circle")
      .first()
      .boundingBox();
    await page.touchscreen.tap(
      point.x + point.width / 2,
      point.y + point.height / 2,
    );
  }
  await tap("继续");
  await page.waitForFunction(
    () =>
      window.heard.at(-1) === "/audio/ri.m4a" &&
      window.heard.includes("/audio/guides/listen.m4a"),
  );
  await tap("答案日");
  await tap("浇浇水");
  await tap("玩好了");
  await waitForSave(page, "learning.sessions", 1);
  await waitForSave(page, "learning.progress.ri.strokeCompleted", false);
  await tap("生活寻宝卡");
  await page.waitForFunction(() =>
    window.heard.includes("/audio/guides/hunt-ri.m4a"),
  );
  await tap("找到后点亮星星");
  await button("找到了！").waitFor();
  await tap("关闭");
  await openParents(page);
  await page.getByRole("button", { name: /添加宝贝/ }).tap();
  await page.getByLabel("宝贝昵称").fill("朵朵");
  await tap("保存档案");
  await tap("进入花园");
  assert.equal(await button("生活寻宝卡").count(), 0);
  await openParents(page);
  await page.getByRole("button", { name: /🐰 宝贝/ }).tap();
  await button("生活寻宝卡").waitFor();
  await page.reload();
  await button("生活寻宝卡").waitFor();
  const active = await page.evaluate(
    (k) => JSON.parse(localStorage[k + ":profiles"]).current,
    key,
  );
  assert.equal(active, "default");
  // 只给当前孩子的测试存档开放第一本绘本。
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage[k]);
    s.books.sun = { unlockedAt: Date.now(), readCount: 0 };
    localStorage[k] = JSON.stringify(s);
  }, key);
  await page.reload();
  await openParents(page);
  await page.getByRole("switch", { name: "20:00 后睡前听书" }).tap();
  await tap("设置好了，继续陪伴");
  await tap("连续听绘本");
  await page.waitForFunction(() =>
    window.heard.includes("/audio/books/sun-0.m4a"),
  );
  await tap("暂停播放");
  await tap("继续听");
  await exitActivity(page);
  await button("小兔睡着了").waitFor();
  await tap("新绘本寄到啦！");
  await tap("月亮下水了，读故事");
  await button("下一页").waitFor();
  await page.goBack();
  await tap("继续玩");
  await tap("自己读");
  for (let i = 0; i < 3; i++) await tap("下一页");
  await tap("读完啦");
  await button("月亮下水了，再读一次").waitFor();
  await waitForSave(page, "books.sun.readCount", 1);
  await page.goBack();
  await button("小兔睡着了").waitFor();
  assert.deepEqual(errors, []);
  console.log("320×640 点亮、返回保护、寻宝、切换存档、睡前连播和书架历史通过");
} finally {
  await browser.close();
}
