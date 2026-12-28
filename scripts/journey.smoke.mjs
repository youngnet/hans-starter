import {
  setupGarden,
  exitActivity,
  answerParentQuestion,
  waitForSave,
} from "./smoke-helpers.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const url = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const output = resolve(process.env.SMOKE_OUT || "output/journey-v3");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const names = { ri: "日", shui: "水", shan: "山" };

async function test(width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: width < 600,
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  await page.addInitScript(() => {
    window.clips = [];
    // new Audio() 创建的媒体元素不在文档树上，直接监听浏览器真正开始播放的事件。
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => window.clips.push(new URL(this.src).pathname),
        { once: true },
      );
      return play.call(this);
    };
  });
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => btn(name).click();
  const state = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("little-hanzi-garden:v3")),
    );
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(
      () =>
        Array.from(document.images).every((i) => i.complete) &&
        !document
          .getAnimations()
          .some(
            (a) =>
              a.playState === "running" &&
              a.effect?.target?.classList?.contains("journey-step"),
          ),
    );
    const size = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
    ]);
    await page.screenshot({
      path: resolve(output, width + "-" + name + ".png"),
    });
    assert.ok(size[0] <= width, name + " 横向溢出 " + size);
    console.log(width, name, size);
  };
  const play = async (name, file) => {
    const n = await page.evaluate(() => window.clips.length);
    await click(name);
    await page.waitForFunction((n) => window.clips.length > n, n);
    const clip = await page.evaluate(() => window.clips.at(-1));
    if (file) assert.equal(clip, "/audio/" + file + ".m4a");
    return clip.split("/").at(-1).split(".")[0];
  };
  async function trace(id) {
    const svg = page.getByRole("img", { name: names[id] + "描红画板" });
    await svg.waitFor();
    await shot(id);
    const { medians } = JSON.parse(
      await readFile("public/strokes/" + id + ".json", "utf8"),
    );
    const box = await svg.boundingBox(),
      size = Math.min(box.width, box.height);
    const move = ([x, y]) =>
      page.mouse.move(
        box.x + (box.width - size) / 2 + (x / 1024) * size,
        box.y + (box.height - size) / 2 + ((900 - y) / 1024) * size,
        { steps: 8 },
      );
    for (const [i, stroke] of medians.entries()) {
      await move(stroke[0]);
      await page.mouse.down();
      for (const p of stroke.slice(1)) await move(p);
      await page.mouse.up();
      await svg
        .locator(".stroke-sandbox-guide.is-complete")
        .nth(i)
        .waitFor({ state: "attached" });
    }
    await btn("继续").waitFor({ state: "hidden" });
  }
  try {
    await page.goto(url);
    await setupGarden(page);
    await btn("和小兔一起玩").waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector(".garden-bunny .rabbit-pose img")?.naturalWidth >
        0,
    );
    await shot("home");
    const resources = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((a) => [a.name, a.decodedBodySize]),
    );
    const scripts = resources.filter(([name]) => name.endsWith(".js"));
    console.log(
      "首页 JS",
      scripts.map(([url, size]) => [url.split("/").at(-1), size]),
    );
    for (const [name] of resources) {
      const { pathname, searchParams } = new URL(name);
      if (pathname.endsWith("/characters.json"))
        assert(searchParams.has("catalog"), "首页提前下载了完整字库");
      assert(
        !/\/assets\/(content|vendor-motion|vendor-activity-icons)-/.test(
          pathname,
        ),
        name,
      );
    }
    // 家长工作台会按需加载管理用的完整字库，首屏资源应在打开它前测量。
    await setupGarden(page, { trace: true });
    await play("听怎么玩", "guides/home");
    await page.locator('.garden-bunny [data-mood="wave"] img').waitFor();
    await click("和小兔一起玩");
    await btn("听日历").waitFor();
    await page.waitForFunction(
      () => window.clips.at(-1) === "/audio/stories/ri.m4a",
    );
    assert(
      !(await page.evaluate(() => window.clips.includes("/audio/ri.m4a"))),
      "图画讲解前重复播放了同一段字词",
    );
    await shot("intro");
    await click("变一变");
    const slider = page.getByRole("slider");
    const wand = "点击魔法棒推进汉字演变";
    await play(wand, "guides/morph-ri");
    await page.waitForFunction(
      () => document.querySelector(".morph-intro input")?.value === "50",
    );
    await shot("morph");
    await slider.fill("75");
    const sampled = await page
      .locator(".morph-stage g:first-child path")
      .evaluateAll((paths) => paths.map((p) => p.getAttribute("d")));
    assert.equal(sampled.length, 4);
    assert.ok(sampled.every((d) => d.includes(" L ") && !d.includes("NaN")));
    await click(wand);
    await page.waitForFunction(
      () => document.querySelector(".morph-intro input")?.value === "100",
    );
    assert.equal(await page.locator(".morph-regular-path").count(), 4);
    await shot("morph-end");
    await play("再听小兔讲日的故事", "guides/morph-ri");
    await click("关闭");
    await play("听怎么玩", "guides/stroke");
    await play("听日历", "words/ri-1");
    await play("听例句和问题", "sentences/ri");
    await page.locator(".journey-line .reading").first().waitFor();
    await click("暂停");
    await click("继续玩");
    await click("动手玩");
    await trace("ri");
    await click("变一变");
    await play(wand, "guides/morph-shui");
    await slider.fill("65");
    await page.waitForTimeout(950);
    assert.equal(await slider.inputValue(), "65");
    await click("关闭");
    await click("动手玩");
    await trace("shui");
    const order = [];
    for (let i = 0; i < 2; i++) {
      const target = i === 0 ? "ri" : "shui";
      await page.waitForFunction(
        (target) => window.clips.at(-1) === "/audio/" + target + ".m4a",
        target,
      );
      const id = await play("听题目");
      assert.ok(names[id]);
      order.push(id);
      if (!i) {
        await shot("quiz");
        const options = await page.getByRole("button", { name: /^答案/ }).all();
        for (const option of options)
          if (
            (await option.getAttribute("aria-label")) !==
            "答案" + names[id]
          ) {
            await option.click();
            assert(await option.isDisabled());
            break;
          }
        await page.getByText(/没关系，再试一次/).waitFor();
      }
      const previous = await page.locator(".step-quiz").elementHandle();
      await click("答案" + names[id]);
      await page.locator(".journey-picture-hint").waitFor();
      await previous.waitForElementState("hidden");
    }
    assert.deepEqual(order, ["ri", "shui"]);
    await btn("浇浇水").waitFor();
    await page.waitForFunction(
      () => window.clips.at(-1) === "/audio/guides/water.m4a",
    );
    await shot("reward");
    await click("浇浇水");
    await page.locator(".finish-bunny .rabbit-pose img").waitFor();
    await shot("finished");
    const done = await btn("玩好了").boundingBox();
    assert.ok(done.y + done.height <= height, "结算按钮未出现在首屏");
    await click("玩好了");
    await waitForSave(page, "learning.sessions", 1);
    await page.reload();
    await btn("再玩一轮").waitFor();
    const saved = await state();
    assert.equal(saved.learning.sessions, 1);
    assert.ok(saved.learning.progress[order[0]].dueAt <= Date.now());
    assert.equal(saved.learning.progress.ri.strokeCompleted, true);
    assert.equal(saved.learning.progress.shui.strokeCompleted, true);
    assert.equal(Object.values(saved.learning.confusions[order[0]])[0], 1);
    for (const [i, id] of order.entries())
      assert.equal(
        saved.learning.progress[id].independentCount,
        Number(i !== 0),
      );
    await click("家长专区");
    await answerParentQuestion(page);
    await click("进入家长专区");
    await page.getByRole("dialog", { name: "家长工作台" }).waitFor();
    await btn("本机备份").waitFor();
    await shot("parent");
    await click("本机备份");
    const pending = page.waitForEvent("download");
    await click("发送或保存备份");
    const backup = await (await pending).path();
    assert.deepEqual(JSON.parse(await readFile(backup, "utf8")), saved);
    await click("管理汉字");
    await click("选择日");
    await click("选择水");
    await click("标为已认识");
    await waitForSave(page, "learning.parentKnown.length", 2);
    assert.equal((await state()).learning.parentKnown.includes("shui"), true);
    await click("学习与设置");
    await page.getByRole("switch", { name: "互动音效" }).click();
    await click("本机备份");
    const input = page.locator('input[type="file"]');
    await input.setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await page.getByText(/无法读取这份备份/).waitFor();
    await waitForSave(page, "settings.enableSfx", false);
    assert.equal((await state()).settings.enableSfx, false);
    await input.setInputFiles(backup);
    await btn("确认替换并恢复").waitFor();
    assert.equal((await state()).learning.parentKnown.includes("ri"), true);
    await click("确认替换并恢复");
    await click("设置好了，继续陪伴");
    await page.reload();
    await btn("和小兔一起玩").waitFor();
    const { daily, ...permanent } = saved;
    assert.equal(daily.done.length, 2);
    assert.deepEqual(await state(), permanent);
    await shot("grown");
    assert.equal(await page.locator(".growth-bed button").count(), 2);
    await page
      .locator("button:visible")
      .filter({ hasText: "宝藏册" })
      .first()
      .click();
    await btn("探索日").waitFor();
    await shot("atlas");
    assert.equal(await page.locator(".album-covers img").count(), 10);
    await play("听贴纸日", "ri");
    await click("下一页贴纸");
    assert.equal(await btn("探索日").count(), 0);
    await click("一起数一数贴纸册");
    await click("探索十");
    await click("变一变");
    await play(wand, "guides/morph-shi-ten");
    await slider.fill("50");
    await page.getByText("轮廓联想", { exact: true }).waitFor();
    await shot("number");
    await click("关闭");
    await exitActivity(page);
    await page
      .locator("button:visible")
      .filter({ hasText: "探险地图" })
      .first()
      .click();
    await page.locator(".theme-card").first().waitFor();
    await page.locator(".theme-card").last().scrollIntoViewIfNeeded();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll(".theme-art img")].filter(
          (i) => i.naturalWidth > 0,
        ).length === 10,
    );
    await page.evaluate(() => scrollTo(0, 0));
    await shot("explore");
    await page.locator(".theme-card.theme-park").click();
    await click("单独认识花");
    await click("动手玩");
    await btn("部件化").waitFor();
    await shot("build");
    await btn("部件化").dragTo(page.locator(".radical-builder-slot.is-empty"));
    await btn("继续").waitFor();
    await page.waitForFunction(
      () => window.clips.at(-1) === "/audio/guides/build-grass.m4a",
    );
    await click("继续");

    assert.deepEqual(errors, []);
    console.log(
      "PASS",
      width,
      order,
      "两字旅程、听音和高亮、拼装、描红、错题、浇水、导出、坏档拒绝与恢复",
    );
  } catch (error) {
    await page.screenshot({ path: resolve(output, width + "-failure.png") });
    console.error(errors, await page.locator("body").innerText());
    throw error;
  } finally {
    await page.close();
  }
}
try {
  for (const [w, h] of [
    [1024, 768],
    [390, 844],
    [1280, 800],
  ])
    await test(w, h);
} finally {
  await browser.close();
}
