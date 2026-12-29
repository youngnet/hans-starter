// 用真实浏览器、触屏点击和项目内的普通话录音验收一轮。每个尺寸使用独立测试档案。
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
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
async function run(width, height, reduce = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  await page.addInitScript(() => {
    window.taps = 0;
    window.narrations = [];
    window.addEventListener("pointerdown", () => window.taps++, true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        "ended",
        () => window.narrations.push(new URL(this.src).pathname),
        { once: true },
      );
      return play.call(this);
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const checkHome = async () => {
    const clashes = await page.evaluate(() => {
      const controls = Array.from(
        document.querySelectorAll(
          ".garden-play button, .growth-bed button, .garden-next, .garden-hunt, .garden-bubble, .garden-actions button",
        ),
      );
      const overlaps = [];
      controls.forEach((el, i) => {
        const a = el.getBoundingClientRect();
        for (const other of controls.slice(i + 1)) {
          const b = other.getBoundingClientRect();
          if (
            a.left < b.right &&
            a.right > b.left &&
            a.top < b.bottom &&
            a.bottom > b.top
          )
            overlaps.push([el.className, other.className]);
        }
      });
      return overlaps;
    });
    assert.deepEqual(
      clashes,
      [],
      JSON.stringify(page.viewportSize()) +
        " 进度、信箱、寻宝和小兔不能挡住彼此",
    );
  };
  const tap = async (name) => {
    const node = button(name);
    await node.waitFor();
    const box = await node.boundingBox();
    assert(
      box &&
        box.y >= 0 &&
        box.y + box.height <= height + 1 &&
        box.x >= 0 &&
        box.x + box.width <= width + 1,
      name + " 在屏幕外 " + JSON.stringify(box),
    );
    await node.tap();
  };
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: resolve(output, width + "-" + name + ".png"),
    });
  };
  try {
    page.setDefaultTimeout(20000);
    await page.goto(url);
    await button("和小兔一起玩").waitFor();
    await page.waitForFunction(
      () => document.querySelector(".garden-bunny img")?.complete,
    );
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await shot("home");
    await checkHome();
    await tap("和小兔一起玩");
    for (const [id, char] of [
      ["ri", "日"],
      ["shui", "水"],
    ]) {
      await button("听" + char + "的读音").waitFor();
      await page.waitForTimeout(600);
      await shot(id);
      for (let i = 1; i <= 4; i++) {
        const svg = button("点亮第" + i + "笔");
        await svg.waitFor();
        if (i === 1) {
          assert(
            await page.evaluate(
              (key) =>
                window.narrations.includes("/audio/stories/" + key + ".m4a"),
              id,
            ),
          );
          await page.waitForTimeout(500);
          await shot(id + "-light");
        }
        const point = await svg
          .locator(".stroke-sandbox-firefly > circle")
          .first()
          .boundingBox();
        assert(point && point.y + point.height <= height);
        await page.touchscreen.tap(
          point.x + point.width / 2,
          point.y + point.height / 2,
        );
      }
    }
    for (const [id, char] of [
      ["ri", "日"],
      ["shui", "水"],
    ]) {
      await page.waitForFunction(
        (key) =>
          document
            .querySelector(".journey-options")
            ?.getAttribute("aria-busy") === "false" &&
          JSON.parse(localStorage.getItem("little-hanzi-garden:v3")).daily.round
            .index === (key === "ri" ? 4 : 5) &&
          document.querySelectorAll(".journey-tile:not(:disabled)").length ===
            2,
        id,
      );
      assert.equal(
        await page.locator(".journey-tile.suggested, .rabbit-sample").count(),
        0,
      );
      await shot(id + "-quiz");
      await tap("答案" + char);
    }
    await button("浇浇水").waitFor();
    assert(await button("玩好了").isVisible());
    await shot("reward");
    await tap("浇浇水");
    await page.waitForTimeout(1100);
    await shot("grown");
    await tap("玩好了");
    await button("再玩一轮").waitFor();
    await page.locator(".garden-adventure .garden-ripple").waitFor();
    const plant = await button("听日的嫩芽").boundingBox();
    const nav = await page.locator(".mobile-nav").boundingBox();
    assert(
      plant && plant.y + plant.height <= (nav?.y ?? height) + 1,
      "新长出的苗应在导航上方",
    );
    await shot("done");
    await checkHome();
    const { taps, saved } = await page.evaluate(() => ({
      taps: window.taps,
      saved: JSON.parse(localStorage.getItem("little-hanzi-garden:v3")),
    }));
    assert.equal(taps, 13);
    assert.equal(saved.learning.sessions, 1);
    assert.deepEqual(saved.daily.done, ["ri", "shui"]);
    for (const id of saved.daily.done) {
      const progress = saved.learning.progress[id];
      assert.equal(progress.independentCount, 1);
      assert.equal(progress.assistedCount, 0);
      assert.equal(progress.strokeCompleted, false);
    }
    await page.reload();
    await button("再玩一轮").waitFor();
    if (width === 320) {
      const problems = [];
      for (const [w, h] of [
        [320, 600],
        [320, 640],
        [375, 667],
        [360, 696],
        [360, 720],
        [414, 736],
        [375, 800],
        [390, 812],
        [428, 926],
        [768, 1024],
        [820, 1180],
        [568, 320],
        [667, 375],
        [844, 390],
        [915, 412],
      ]) {
        await page.setViewportSize({ width: w, height: h });
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            ),
        );
        try {
          await checkHome();
        } catch (e) {
          problems.push(e.message);
          await shot("overlap-" + w + "x" + h);
        }
      }
      assert.deepEqual(problems, []);
    }
    assert.deepEqual(errors, []);
    console.log({ width, height, taps, done: saved.daily.done, errors });
  } catch (error) {
    await shot("error");
    console.error(
      width,
      errors,
      await page.evaluate(() => [
        window.taps,
        window.narrations,
        document.body.innerText,
      ]),
    );
    throw error;
  } finally {
    await page.close();
  }
}
try {
  const results = await Promise.allSettled([
    run(390, 844),
    run(1024, 768),
    run(360, 640, true),
    run(320, 568),
  ]);
  for (const r of results) if (r.status === "rejected") throw r.reason;
} finally {
  await browser.close();
}
