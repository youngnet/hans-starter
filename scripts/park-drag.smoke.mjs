import { setupGarden, waitForSave } from "./smoke-helpers.mjs";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// 使用已安装的 Playwright；也可通过环境变量指定浏览器运行时，无需改动应用依赖。
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}),
});
const baseURL = process.env.PARK_BASE_URL || "http://127.0.0.1:5173";
const output = resolve(process.env.PARK_OUTPUT || "output/park-drag-v3");
await mkdir(output, { recursive: true });
const report = { layouts: [], actions: [], checks: [], errors: [] };

const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const source = (page, kind = "水壶") => page.getByRole("button", { name: `${kind}物件`, exact: true });
const target = (page, kind = "小河") => page.getByRole("button", { name: `${kind}目标`, exact: true });
const phase = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("little-hanzi-garden:v3")).scenes.park.phase);

async function ready(page) {
  await page.waitForFunction(() => document.querySelector('[aria-label="小花园互动场景"]')?.getAttribute("aria-busy") === "false");
}

async function enter(page) {
  await page.goto(baseURL);
  await setupGarden(page);
  await page.getByRole("button", { name: "去公园种花", exact: true }).click();
  await page.getByRole("button", { name: "一起出发", exact: true }).click();
  await ready(page);
  await waitForSave(page, "scenes.park.phase", "explore");
}

async function layout(page, name) {
  await page.screenshot({ path: resolve(output, `${name}-ready.png`) });
  const result = await page.evaluate(() => {
    const stage = document.querySelector(".park-stage").getBoundingClientRect();
    const object = document.querySelector(".park-object").getBoundingClientRect();
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight, stageBottom: stage.bottom, objectWidth: object.width };
  });
  assert.ok(result.scrollWidth <= result.width, `${name}: horizontal overflow`);
  assert.ok(result.scrollHeight <= result.height + 1, `${name}: vertical overflow ${JSON.stringify(result)}`);
  assert.ok(result.stageBottom < result.height, `${name}: scene outside viewport`);
  assert.ok(result.objectWidth >= 80, `${name}: object too small to grab`);
  report.layouts.push({ name, ...result });
}

async function pointer(page, touch) {
  if (!touch) return {
    down: async (point) => { await page.mouse.move(point.x, point.y); await page.mouse.down(); },
    move: async (point) => page.mouse.move(point.x, point.y, { steps: 5 }),
    up: async () => page.mouse.up(),
    close: async () => {},
  };
  const cdp = await page.context().newCDPSession(page);
  return {
    down: (point) => cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...point, id: 1 }] }),
    move: (point) => cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...point, id: 1 }] }),
    up: () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }),
    close: () => cdp.detach(),
  };
}

async function visibleObject(page, name) {
  const result = await page.locator(".park-object").evaluate((element) => {
    const box = element.getBoundingClientRect();
    const stage = element.closest(".park-stage").getBoundingClientRect();
    const art = element.querySelector("img.scene-piece:not([hidden])");
    return { inside: box.left >= stage.left && box.right <= stage.right && box.top >= stage.top && box.bottom <= stage.bottom, opacity: getComputedStyle(element).opacity, background: getComputedStyle(element).backgroundColor, hasArt: art?.naturalWidth > 0 && getComputedStyle(art).visibility === "visible" };
  });
  assert.ok(result.inside && result.hasArt && Number(result.opacity) > 0.9, `${name}: object hidden or clipped ${JSON.stringify(result)}`);
  assert.equal(result.background, "rgba(0, 0, 0, 0)", `${name}: opaque button hides the object`);
}

async function drag(page, touch, kind, destination, label) {
  await ready(page);
  await waitForSave(page, "scenes.park.phase", "explore");
  const from = center(await source(page, kind).boundingBox());
  const targetBox = await target(page, destination).boundingBox();
  const to = center(targetBox);
  if (touch && destination === "小河") to.x += targetBox.width / 2 - 3;
  const input = await pointer(page, touch);
  const started = Date.now();
  await input.down(from);
  await input.move({ x: from.x + (to.x - from.x) * 0.55, y: from.y + (to.y - from.y) * 0.55 });
  const moved = center(await source(page, kind).boundingBox());
  assert.ok(Math.hypot(moved.x - from.x, moved.y - from.y) > 20, `${label}: object did not follow pointer`);
  await visibleObject(page, label);
  assert.equal(await phase(page), "explore", `${label}: action reported before release`);
  await page.screenshot({ path: resolve(output, `${label}-drag.png`) });
  await input.move(to);
  await page.waitForFunction(() => document.querySelector(".park-status").textContent.includes("松手"));
  await input.up();
  const mood=destination==="花坛"?"pour":"walk";
  await page.waitForFunction(mood=>document.querySelector('.park-actor [data-mood="'+mood+'"] .rabbit-pose img')?.naturalWidth>0,mood,{timeout:1800});
  await visibleObject(page, `${label}-action`);
  if (destination === "小河") {
    await page.locator(".park-full-can:not([hidden])").waitFor({ timeout: 1000 });
  }
  await page.getByRole("button", { name: "认一认这个字", exact: true }).waitFor();
  assert.ok(Date.now() - started >= 450, `${label}: action animation skipped`);
  await input.close();
  report.actions.push({ label, touch, kind, destination, elapsed: Date.now() - started });
}

async function next(page, character) {
  await page.getByRole("button", { name: "认一认这个字", exact: true }).click();
  await page.getByRole("button", { name: `选字${character}`, exact: true }).click();
  await page.getByRole("button", { name: "继续探险", exact: true }).click();
}

try {
  for (const [width, height, touch] of [[1024, 768, false], [390, 844, true], [360, 746, true], [1280, 800, false]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: "no-preference" });
    const page = await context.newPage();
    page.on("pageerror", (error) => report.errors.push(error.message));
    const name = `${width}x${height}`;
    await enter(page);
    await layout(page, name);
    await page.screenshot({ path: resolve(output, `${name}-ready.png`) });

    // 放到场景外必须复位，随后仍能再次拿起。
    const original = center(await source(page).boundingBox());
    const stage = await page.locator(".park-stage").boundingBox();
    const input = await pointer(page, touch);
    await input.down(original);
    await input.move({ x: stage.x - 8, y: stage.y - 8 });
    await visibleObject(page, `${name}-edge`);
    await input.up();
    await input.close();
    assert.deepEqual(center(await source(page).boundingBox()), original, `${name}: bad drop did not reset`);
    assert.equal(await phase(page), "explore");
    report.checks.push(`${name}: outside drop returns object`);

    await drag(page, touch, "水壶", "小河", `${name}-water`);
    await next(page, "水");
    await drag(page, touch, "水壶", "花坛", `${name}-flower`);
    await next(page, "花");
    await drag(page, touch, "木头", "木牌", `${name}-wood`);
    await next(page, "木");
    await page.getByRole("button", { name: "把小花种进花园" }).click();
    await page.getByRole("button", { name: "玩好了", exact: true }).waitFor();
    report.checks.push(`${name}: completed all three tasks`);
    await context.close();
  }

  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => report.errors.push(error.message));
  await enter(page);
  // 失焦取消拖动；暂停取消尚未完成的动作，恢复后键盘仍能操作。
  const input = await pointer(page, false);
  await input.down(center(await source(page).boundingBox()));
  await input.move({ x: 500, y: 450 });
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await input.up();
  assert.equal(await source(page).getAttribute("aria-pressed"), "false");
  await source(page).focus();
  await page.keyboard.press("Enter");
  await target(page).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await page.waitForFunction((start) => performance.now() - start > 900, await page.evaluate(() => performance.now()));
  assert.equal(await phase(page), "explore", "paused animation committed the action");
  await page.getByRole("button", { name: "继续玩", exact: true }).click();
  await source(page).focus();
  await page.keyboard.press("Enter");
  await target(page).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "认一认这个字", exact: true }).waitFor();
  report.checks.push("blur cancels dragging", "pause cancels animation", "keyboard selection completes after resuming");
  await context.close();
  assert.deepEqual(report.errors, []);
  console.log(JSON.stringify(report, null, 2));
} finally {
  await writeFile(resolve(output, "report.json"), JSON.stringify(report, null, 2));
  await browser.close();
}
