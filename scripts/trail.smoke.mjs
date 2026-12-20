import { answerParentQuestion, waitForSave } from "./smoke-helpers.mjs";
// 全新浏览器上下文。仅固定日期，不预填、替换或修改应用存档。
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const base = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const out = resolve(process.env.SMOKE_OUT || "output/trail-v3");
await mkdir(out, { recursive: true });
const chars = JSON.parse(await readFile("src/data/characters.json", "utf8"));
const errors = [];
async function check(width, height) {
  const motion = width === 390;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    reducedMotion: motion ? "no-preference" : "reduce",
  });
  page.setDefaultTimeout(5500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.addInitScript(() => {
    window.animations = [];
    document.addEventListener("animationstart", (event) =>
      window.animations.push(event.animationName),
    );
    window.audio = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => window.audio.push(new URL(this.src).pathname),
        { once: true },
      );
      return play.call(this);
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tap = async (name) => button(name).tap();
  const checkMotion = async (...names) => {
    if (motion)
      await page.waitForFunction(
        (names) => names.every((name) => window.animations.includes(name)),
        names,
      );
    else assert.deepEqual(await page.evaluate(() => window.animations), []);
  };
  const settled = (selector) =>
    page
      .locator(selector)
      .evaluate((node) =>
        Promise.all(
          node.getAnimations({ subtree: true }).map((a) => a.finished),
        ),
      );
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page
      .locator(".journey-finish img")
      .evaluateAll((images) =>
        Promise.all(images.map((image) => image.decode())),
      );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name + " overflow",
    );
    await page.screenshot({ path: resolve(out, width + "-" + name + ".png") });
  };
  const state = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("little-hanzi-garden:v3")),
    );
  const question = async (fill = false) => {
    await button(fill ? "听完整句子" : "听题目").waitFor();
    const clip = await page.waitForFunction(
      (fill) =>
        window.audio.find((src) =>
          fill
            ? /^\/audio\/sentences\//.test(src)
            : /^\/audio\/[^/]+\.m4a$/.test(src),
        ),
      fill,
    );
    await page.locator(".journey-listen.is-playing").waitFor();
    const id = (await clip.jsonValue()).split("/").at(-1).split(".")[0];
    const item = chars.find((c) => c.id === id);
    assert.ok(item, id);
    await page.evaluate(() => (window.audio = []));
    await tap((fill ? "填入" : "答案") + item.char);
    await tap("继续");
    return item.char;
  };
  try {
    await page.clock.setFixedTime(new Date(2026, 5, 8, 12));
    await page.goto(base);
    for (const [i, letters] of ["日水山", "下大上", "月小三"].entries()) {
      await page
        .locator("button:visible")
        .filter({ hasText: "探险地图" })
        .first()
        .tap();
      const current = page.locator('.trail-stone[aria-current="step"]');
      assert.equal(
        (await current.innerText()).replace(/[^\p{Script=Han}]/gu, ""),
        letters,
      );
      await shot("map-" + i);
      await current.tap();
      for (const [j, letter] of [...letters].entries()) {
        await button("听" + letter + "的读音").waitFor();
        await tap(j < 2 ? "下一个字" : "动手玩");
      }
      await tap("这次先跳过");
      await tap("这次先跳过");
      const seen = [];
      for (let k = 0; k < 3; k++) seen.push(await question());
      assert.deepEqual(new Set(seen), new Set(letters));
      await question(true);
      await waitForSave(page, "learning.sessions", i + 1);
      assert.equal((await state()).learning.sessions, i + 1);
      if (i === 0) {
        await shot("badge-box");
        await tap("解开蝴蝶结");
        await tap("打开礼盒");
        await checkMotion("unwrap-prize", "medal-shimmer");
        await settled(".medal-reveal");
        await shot("medal");
        await tap("开心收下");
      }
      if (i === 1) {
        await tap("解开蝴蝶结");
        await checkMotion("untie");
        await settled(".gift-box");
        await shot("untied");
        await tap("打开礼盒");
        await settled(".accessory-prize");
        await shot("prize");
        await tap("戴上小花胸针");
        await waitForSave(page, "wardrobe.equipped.neck", "flower");
        assert.equal((await state()).wardrobe.equipped.neck, "flower");
        await checkMotion("bunny-twirl");
        await settled(".finish-bunny");
        await shot("flower");
      }
      if (i === 2) {
        await settled(".letter-art");
        await shot("sealed");
        await tap("拆开绘本来信");
        await checkMotion("deliver-letter", "break-wax", "unfold-cover");
        await settled(".letter-art");
        await shot("letter");
        await page.getByRole("button", { name: /马上读故事/ }).tap();
        await tap("自己读");
        await tap("点读字：日");
        assert.equal(
          await page.locator("[data-highlighted=true]").innerText(),
          "日",
        );
        await tap("休息一下");
        assert.ok(await button("下一页").isDisabled());
        await tap("继续阅读");
        for (let j = 0; j < 3; j++) await tap("下一页");
        await tap("读完啦");
        await button("月亮下水了，再读一次").waitFor();
        await checkMotion("wooden-stamp", "ink-spread");
        assert(
          await page.locator(".book-stamp-notice span").evaluate((stamp) => {
            const nav = document
              .querySelector(".mobile-nav")
              ?.getBoundingClientRect();
            return (
              stamp.getBoundingClientRect().bottom <= (nav?.top || innerHeight)
            );
          }),
          "落印不能被底部导航挡住",
        );
        await shot("book-stamp");
        await waitForSave(page, "books.sun.readCount", 1);
        assert.equal((await state()).books.sun.readCount, 1);
        assert.ok((await state()).stamps["book-sun"]);
      } else {
        await tap("玩好了");
        await tap("小小汉字园首页");
      }
      await page.reload();
      await button("小小汉字园首页").waitFor();
      assert.equal(
        Object.values((await state()).learning.progress).filter(
          (p) => p.completedAt,
        ).length,
        3 * (i + 1),
      );
      if (i >= 1)
        assert.equal((await state()).wardrobe.equipped.neck, "flower");
    }
    await page.clock.setFixedTime(new Date(2026, 5, 9, 13));
    await page.goto(base + "#home");
    await page.reload();
    await button("帮小兔摘苹果").waitFor();
    await shot("home");
    assert.equal(
      await page.evaluate(() => {
        const controls = Array.from(
          document.querySelectorAll(
            ".garden-play button, .growth-bed button, .garden-apple, .garden-mail",
          ),
        );
        return controls.some((a, i) => {
          const box = a.getBoundingClientRect();
          return controls.slice(i + 1).some((b) => {
            const other = b.getBoundingClientRect();
            return (
              box.left < other.right &&
              box.right > other.left &&
              box.top < other.bottom &&
              box.bottom > other.top
            );
          });
        });
      }),
      false,
      "花园入口必须避开最近的汉字",
    );

    await tap("帮小兔摘苹果");
    for (let i = 0; i < 3; i++) await question();
    await tap("开心收下");
    await tap("玩好了");
    await waitForSave(page, "learning.sessions", 4);
    const final = await state();
    assert.equal(Object.keys(final.learning.progress).length, 9);
    assert.equal(final.learning.sessions, 4);
    assert.equal(Object.keys(final.learning.days).length, 2);
    assert.equal(
      Object.values(final.learning.progress).filter((x) => x.stage === "bud")
        .length,
      3,
    );
    await tap("帮小兔摘苹果");
    for (let i = 0; i < 3; i++) await question();
    await shot("seeds");
    await waitForSave(page, "learning.sessions", 5);
    const beforeWater = await state();
    await tap("浇浇水");
    await checkMotion("seed-drop", "sprout-rise");
    await settled(".grown-mark");
    assert.equal(await page.locator(".grown-mark button").count(), 3);
    assert.deepEqual(await state(), beforeWater);
    await shot("watered");
    await tap("玩好了");
    await page
      .locator("button:visible")
      .filter({ hasText: "宝藏册" })
      .first()
      .tap();
    await button("查看故事读者").tap();
    await tap("翻看徽章");
    await shot("badge");
    await tap("看好啦");
    if (width === 1024) {
      await tap("家长专区");
      await answerParentQuestion(page);
      await tap("进入家长专区");
      await tap("管理汉字");
      await page.getByLabel("课程级别").selectOption("1");
      await tap("选择日");
      await page.evaluate(() => {
        window.print = () => {
          window.printRequests = (window.printRequests ?? 0) + 1;
        };
      });
      for (const name of ["打印选中字卡", "打印本周伴读单"]) {
        await tap(name);
        await page.emulateMedia({ media: "print" });
        assert.ok(await page.locator(".print-sheets").isVisible());
        assert.match(await page.locator(".print-sheets").innerText(), /日/);
        assert.ok(!(await page.locator(".parent-hub").isVisible()));
        const data = await page.pdf({ format: "A4", preferCSSPageSize: true });
        assert.ok(data.length > 3000);
        await page.emulateMedia({ media: "screen" });
      }
      assert.equal(await page.evaluate(() => window.printRequests), 2);
    }
    assert.deepEqual(errors, []);
    console.log(
      width,
      "前九字自动播题、胸针、绘本、印章、跨日复习、徽章和存档均通过",
    );
  } catch (e) {
    await shot("failure");
    console.error(await page.locator("body").innerText(), errors);
    throw e;
  } finally {
    await page.close();
  }
}
try {
  for (const dims of [
    [390, 844],
    [1024, 768],
    [360, 746],
  ])
    await check(...dims);
} finally {
  await browser.close();
}
