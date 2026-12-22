import { setupGarden, toggleSound, exitActivity } from "./smoke-helpers.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const url = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const items = JSON.parse(await readFile("src/data/characters.json", "utf8"));
const errors = [];
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(5500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  p.on("console", (m) => {
    if (m.type() === "error" && m.text().includes("attribute d"))
      errors.push(m.text());
  });
  const btn = (name) => p.getByRole("button", { name, exact: true });
  await p.goto(url + "#garden");
  await setupGarden(p);
  await toggleSound(p);
  const covers = p.locator(".album-covers button");
  await covers.first().waitFor();
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    await covers.nth(i).click();
    for (;;) {
      const batch = await p
        .locator(".album-sticker")
        .evaluateAll(async (cards) =>
          Promise.all(
            cards.map(async (card) => {
              const image = card.querySelector("svg.concept-picture");
              if (!(image?.getBoundingClientRect().width > 0))
                throw Error("字卡无法显示");
              for (const ref of image.querySelectorAll("image")) {
                const img = new Image();
                img.src = ref.getAttribute("href");
                await img.decode();
                if (img.naturalWidth !== 256) throw Error(img.src);
              }
              return card.querySelector("strong").textContent;
            }),
          ),
        );
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        390,
      );
      batch.forEach((c) => seen.add(c));
      if (await btn("下一页贴纸").isDisabled()) break;
      await btn("下一页贴纸").click();
    }
  }
  assert.deepEqual(seen, new Set(items.map((c) => c.char)));
  console.log("300 张贴纸全部可见，图像可解码");
  await p
    .locator("button:visible")
    .filter({ hasText: "探险地图" })
    .first()
    .click();
  let completed = 0;
  for (const item of items.filter((c) => c.level === 1)) {
    await p.locator(".theme-card.theme-" + item.theme).click();
    await btn("单独认识" + item.char).click();
    await btn("变一变").click();
    const slider = p.getByRole("slider");
    await p
      .locator(".morph-regular-path")
      .first()
      .waitFor({ state: "attached" });
    await btn("点击魔法棒推进汉字演变").click();
    assert.equal(await slider.inputValue(), "50", item.char);
    const outline = await p
      .locator(".morph-stage g:first-child path")
      .first()
      .evaluate((path) => path.getTotalLength());
    assert.ok(outline > 0, item.char);
    await slider.fill("75");
    const paths = await p
      .locator(".morph-stage g:first-child path")
      .evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));
    assert.ok(
      paths.every((d) => d.includes(" L ") && !d.includes("NaN")),
      item.char,
    );
    await btn("点击魔法棒推进汉字演变").click();
    assert.equal(await slider.inputValue(), "100", item.char);
    const data = JSON.parse(
      await readFile("public/strokes/" + item.id + ".json", "utf8"),
    );
    assert.deepEqual(
      await p
        .locator(".morph-regular-path")
        .evaluateAll((paths) => paths.map((p) => p.getAttribute("d"))),
      data.strokes,
    );
    assert.equal(await p.locator(".morph-stage>span").count(), 0);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    await btn("关闭").click();
    await exitActivity(p);
    await p.goto(url + "#explore");
    completed++;
  }
  assert.equal(completed, 40);
  console.log(
    "40 个 L1 字的轮廓、中间帧与最终笔画吻合，关闭拼音与减少动态效果生效",
  );
  await p.close();
  for (const [width, height] of [
    [390, 844],
    [1024, 768],
    [1280, 800],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    await setupGarden(page);
    const pose = page.locator(".rabbit-pose");
    await page.waitForFunction(
      () => document.querySelector(".rabbit-pose img")?.naturalWidth > 0,
    );
    const measure = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const stamps = [];
            function tick(now) {
              stamps.push(now);
              if (now - stamps[0] < 1500) requestAnimationFrame(tick);
              else
                resolve(
                  Math.round(
                    ((stamps.length - 1) * 10000) / (now - stamps[0]),
                  ) / 10,
                );
            }
            requestAnimationFrame(tick);
          }),
      );
    const first = await pose.evaluate((el) => getComputedStyle(el).transform);
    const fps = await measure();
    assert.notEqual(
      await pose.evaluate((el) => getComputedStyle(el).transform),
      first,
    );
    await page.getByRole("button", { name: "认识日", exact: true }).click();
    await page.getByRole("button", { name: "变一变", exact: true }).click();
    await page
      .locator(".morph-regular-path")
      .first()
      .waitFor({ state: "attached" });
    const wand = page.getByRole("button", { name: "点击魔法棒推进汉字演变" });
    await wand.click();
    const animFps = measure();
    await page.waitForFunction(
      () => document.querySelector(".morph-intro input").value === "50",
    );
    await wand.click();
    console.log(
      width + "×" + height,
      "桌面无头浏览器 rAF 采样，首页",
      fps,
      "变形",
      await animFps,
    );
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
