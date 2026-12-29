import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { setupGarden, toggleSound, waitForSave } from "./smoke-helpers.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const root = resolve("output/pond");
await mkdir(root, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--enable-unsafe-swiftshader"],
});

async function play(width, height, { mute = false, reduce = false } = {}) {
  const size = width + "x" + height;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (line) => {
    if (
      /SCRIPT ERROR|Shader compilation failed|Program linking failed/.test(
        line.text(),
      )
    )
      errors.push(line.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && /\/(adventure|audio)\//.test(res.url()))
      errors.push(res.url());
  });
  await page.addInitScript(() => {
    window.spoken = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => window.spoken.push(new URL(this.src).pathname),
        { once: true },
      );
      return play.call(this);
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tap = async (name) => {
    const control = button(name);
    await control.waitFor();
    const box = await control.boundingBox();
    const view = page.viewportSize();
    assert(
      box &&
        box.x >= -1 &&
        box.y >= -1 &&
        box.x + box.width <= view.width + 1 &&
        box.y + box.height <= view.height + 1,
      name + " 超出屏幕 " + JSON.stringify(box),
    );
    await control.tap();
  };
  const shot = async (label) => {
    await page.screenshot({ path: resolve(root, size + "-" + label + ".png") });
  };
  const snapshot = () =>
    page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("little-hanzi-garden:v3"));
      // 正常游玩计入当日陪伴时间，其余学习记录、每日任务和冒险进度不变。
      for (const [key, day] of Object.entries(saved.learning.days)) {
        delete day.seconds;
        if (!day.sessions && !day.ids.length) delete saved.learning.days[key];
      }
      return saved;
    });
  const sun = "日，日光";
  const water = "水，水花";
  const reflection = "点点水中的太阳";
  const check = async (name, active) =>
    assert.equal(
      await button(name).getAttribute("aria-pressed"),
      String(active),
    );
  const reveal = async (name) => {
    const since = await page.evaluate(() => window.spoken.length);
    await tap(name);
    await check(name, true);
    if (!mute) {
      const word = name === sun ? "ri-2" : "shui-2";
      await page.waitForFunction(
        ([word, since]) =>
          window.spoken[since] === "/audio/island/words/" + word + ".m4a",
        [word, since],
      );
    }
  };

  try {
    await page.goto(base);
    await setupGarden(page);
    await shot("garden");
    if (mute) {
      await toggleSound(page);
      await waitForSave(page, "settings.sound", false);
    }
    await page.evaluate(() => {
      window.spoken = [];
    });
    await tap("家园冒险");
    await page
      .locator('.adventure[data-status="ready"]')
      .waitFor({ timeout: 46000 });
    if (width > height) {
      await tap("变成夜晚");
      await waitForSave(page, "adventure.night", true);
    }
    const before = await snapshot();
    await shot("entrance");
    if (width === 390) {
      // 竖屏出生点能看到桥边画牌，也单独走一遍 Godot 触屏入口。
      await page.waitForTimeout(500);
      const zoom = Math.min(width / 304, height / 330, Math.max(width / 548, height / 465));
      await page.touchscreen.tap(width / 2 + (704 - 640) * zoom, height / 2 + (368 - 543) * zoom);
    } else {
      await tap("把太阳藏进水里");
    }
    await page.locator('main.adventure[data-mode="pond"]').waitFor();
    if (!mute) {
      await page.waitForFunction(() => window.spoken.includes("/audio/island/pond.m4a"));
    }
    await check(sun, false);
    await check(water, false);
    await page.waitForTimeout(450);
    await shot("start");

    const [first, second] = width > height ? [water, sun] : [sun, water];
    await reveal(first);
    await check(second, false);
    assert.equal(await button(reflection).isVisible(), false);
    await shot("first");
    await tap("暂停");
    await shot("paused");
    await tap("继续玩");
    await check(first, true);
    await check(second, false);
    await reveal(second);
    await button(reflection).waitFor();
    if (!mute) {
      await page.waitForFunction(() => window.spoken.includes("/audio/island/reflection.m4a"));
    }
    await page.waitForTimeout(1600);
    await shot("reflection");
    await tap(reflection);
    await page.locator(".pond-reflection:not(.rabbit-point)").waitFor();
    await page.waitForTimeout(240);
    await shot("ripple");
    if (width < height) {
      await page.setViewportSize({ width: height, height: width });
      await page.waitForTimeout(600);
      await tap(reflection);
      await shot("rotated");
      await page.setViewportSize({ width, height });
    }
    await tap("再玩一次");
    await check(sun, false);
    await check(water, false);
    assert.equal(await button(reflection).isVisible(), false);
    await tap(second);
    assert.equal(await button(reflection).isVisible(), false);
    await tap(first);
    await tap(reflection);
    await tap("回到星灯岛");
    await page.locator('main.adventure[data-mode="walk"]').waitFor();
    await button(before.adventure.night ? "变成白天" : "变成夜晚").waitFor();
    await tap("返回上一页");
    await tap("回花园");
    await button("家园冒险").waitFor();
    if (mute)
      assert.deepEqual(
        await page.evaluate(() => window.spoken),
        [],
      );
    await page.reload();
    await setupGarden(page);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(errors, []);
    console.log({ size, mute, reduce, first, night: before.adventure.night });
  } catch (error) {
    console.error(size, errors, await page.locator("body").innerText());
    await shot("failure");
    throw error;
  } finally {
    await page.close();
  }
}

try {
  await play(390, 844);
  await play(844, 390, { mute: true, reduce: true });
  await play(1060, 748);
} finally {
  await browser.close();
}
