import {
  setupGarden,
  toggleSound,
  exitActivity,
  waitForSave,
} from "./smoke-helpers.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const out = resolve(process.env.SMOKE_OUT || "output/books-v3");
await mkdir(out, { recursive: true });
const json = async (key) =>
  JSON.parse(await readFile("src/data/" + key + ".json", "utf8"));
const [books, characters, scenes] = await Promise.all(
  ["books", "characters", "scenes"].map(json),
);
const timings = JSON.parse(
  await readFile("assets/source/audio-timings.json", "utf8"),
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const errors = [];
const key = "little-hanzi-garden:v3";
async function profile(width, height, level = 2) {
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(7500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  await p.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    window.events = [];
    HTMLMediaElement.prototype.play = function () {
      const path = new URL(this.src).pathname;
      this.addEventListener(
        "playing",
        () => {
          window.events.push(path);
          if (!path.includes("/books/")) return;
          window.track = this;
          window.started = {};
          window.ended = false;
          this.addEventListener(
            "ended",
            () => {
              window.ended = true;
            },
            { once: true },
          );
        },
        { once: true },
      );
      return play.call(this);
    };
    new MutationObserver(() => {
      const el = document.querySelector('[data-highlighted="true"]');
      if (!el || !window.track) return;
      const index = el.dataset.testid.split("-").at(-1);
      window.started[index] ??= window.track.currentTime * 1000;
    }).observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-highlighted"],
    });
  });
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const tap = (name) => btn(name).tap();
  const state = () => p.evaluate((k) => JSON.parse(localStorage[k]), key);
  const shot = async (name) => {
    await p.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images]
          .filter(
            (i) =>
              i.loading !== "lazy" ||
              i.getBoundingClientRect().top < innerHeight,
          )
          .map((i) => i.decode().catch(() => {})),
      );
    });
    await p.screenshot({ path: resolve(out, width + "-" + name + ".png") });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      name + " horizontal overflow",
    );
  };
  await p.goto(base);
  await setupGarden(p);
  await btn("绘本信箱").waitFor();
  await p.waitForFunction((k) => !!localStorage[k], key);
  const save = await state();
  save.learning.parentKnown = characters
    .filter((c) => c.level <= level)
    .map((c) => c.id);
  save.learning.confusions = { ri: { "mu-eye": 2 } };
  await p.evaluate(
    ([k, v]) => localStorage.setItem(k, JSON.stringify(v)),
    [key, save],
  );
  await p.reload();
  await btn("新绘本寄到啦！").waitFor();
  return { p, btn, tap, state, shot };
}
async function measure() {
  const { p, tap, state } = await profile(360, 746, 4);
  await tap("新绘本寄到啦！");
  const measurements = [];
  const problems = [];
  for (const book of books) {
    await tap(book.title + "，读故事");
    for (const [n, page] of book.pages.entries()) {
      const id = "books/" + book.id + "-" + n;
      if (n) await tap("下一页");
      await p.waitForFunction(
        (id) => window.track?.src.includes("/" + id + ".m4a") && window.ended,
        id,
      );
      const actual = await p.evaluate(() => window.started);
      const layout = await p.evaluate(() => {
        const $ = (selector) => document.querySelector(selector);
        const words = $(".mini-book-text");
        const rest = $(".mini-book-rest");
        const art = $(".mini-book-art");
        return {
          words: words.textContent,
          overflow: Math.max(0, words.scrollWidth - words.clientWidth - 1),
          offscreen: Math.max(
            0,
            $(".mini-book-controls").getBoundingClientRect().bottom -
              innerHeight -
              1,
          ),
          art: !!art?.naturalWidth,
          rest: rest.scrollWidth <= rest.clientWidth + 1,
          spots: [...document.querySelectorAll(".mini-book-spot")].every(
            (el) => {
              const rect = el.getBoundingClientRect();
              return el.contains(
                document.elementFromPoint(
                  rect.x + rect.width / 2,
                  rect.y + rect.height / 2,
                ),
              );
            },
          ),
        };
      });
      if (
        layout.overflow ||
        layout.offscreen ||
        !layout.spots ||
        !layout.rest ||
        !layout.art
      ) {
        problems.push({ id, ...layout });
        if (problems.length <= 4)
          await p.screenshot({
            path: resolve(out, book.id + "-" + n + ".png"),
          });
      }
      assert.equal(layout.words, page.text, id);
      let offset = 0;
      for (const t of timings[id]) {
        const pos = page.text.indexOf(t.text, offset);
        assert(pos >= 0, id);
        for (let j = 0; j < t.text.length; j++) {
          const index = pos + j;
          const expected =
            t.startMs + ((t.endMs - t.startMs) * j) / t.text.length;
          assert(index in actual, id + " missing highlight " + index);
          measurements.push({
            id,
            index,
            expected,
            actual: actual[index],
            delta: Math.round(Math.abs(actual[index] - expected)),
          });
        }
        offset = pos + t.text.length;
      }
      assert.equal(
        Object.keys(actual).length,
        page.text.match(/\p{Script=Han}/gu).length,
      );
    }
    await tap("读完啦");
    await p.getByRole("heading", { name: "绘本小书屋" }).waitFor();
    await waitForSave(p, "books." + book.id + ".readCount", 1);
    assert.equal((await state()).books[book.id].readCount, 1);
    console.log(book.id, "recorded", measurements.length);
  }
  const max = Math.max(...measurements.map((m) => m.delta));
  await writeFile(
    resolve(out, "highlight.json"),
    JSON.stringify({ max, measurements }, null, 2),
  );
  console.log(
    "Edge WordBoundary vs DOM at media time",
    measurements.length,
    "characters, max",
    max,
    "ms",
  );
  assert(max < 120);
  assert.deepEqual(problems, []);
  await p.close();
}
async function checkReadings() {
  const { p, tap } = await profile(360, 746, 4);
  await tap("新绘本寄到啦！");
  const keys = new Set();
  let positions = 0;
  for (const book of books) {
    if (!book.pages.some((page) => page.readings)) continue;
    await tap(book.title + "，读故事");
    await tap("自己读");
    for (const [n, page] of book.pages.entries()) {
      if (n) await tap("下一页");
      for (const [index, key] of Object.entries(page.readings ?? {})) {
        const letter = p.getByTestId("book-letter-" + index);
        assert.equal(await letter.textContent(), page.text[index], book.id);
        await p.evaluate(() => (window.events = []));
        await letter.tap();
        await p.waitForFunction(() =>
          window.events.some((path) =>
            /^\/audio\/(letters|readings)\//.test(path),
          ),
        );
        assert.equal(
          await p.evaluate(() => window.events.at(-1)),
          "/audio/readings/" + key + ".m4a",
          book.id + "-" + n + " " + page.text[index],
        );
        keys.add(key);
        positions++;
      }
    }
    await tap("读完啦");
  }
  assert.deepEqual(keys, new Set(Object.keys(await json("readings"))));
  console.log(positions, "个点读位置，实际播放", keys.size, "种语境读音");
  await p.close();
}
async function checkLibrary() {
  const { p, tap, btn, shot, state } = await profile(360, 746, 4);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await tap("新绘本寄到啦！");
  await tap("跳到三级，小镇的一天");
  assert.equal(await p.locator(".story-cover.open").count(), 30);
  await shot("town");
  await tap("镜子里的朋友，读故事");
  await tap("自己读");
  await tap("点读字：镜");
  await p.waitForFunction(
    (path) => window.events.includes(path),
    "/audio/letters/" + "镜".codePointAt(0) + ".m4a",
  );
  await tap("点一点笑脸");
  await shot("mirror");
  await exitActivity(p, "退出绘本");
  await p.goto(base + "#books");
  await tap("跳到四级，四季与远方");
  await shot("seasons");
  await p.goto(base + "#explore");
  await p.locator(".trail-chapters").waitFor();
  const listed = [];
  for (const level of [3, 4]) {
    await p
      .locator(".trail-chapters button")
      .nth(level - 1)
      .tap();
    while (await btn("前一段路").isEnabled()) await tap("前一段路");
    do {
      const aside = p.locator(".trail-aside button");
      const clipped = await aside.evaluateAll((elements) =>
        elements
          .filter((el) => {
            const box = el.getBoundingClientRect(),
              land = el.closest(".trail-land").getBoundingClientRect();
            return (
              box.left < land.left - 1 ||
              box.right > land.right + 1 ||
              box.top < land.top ||
              box.bottom > land.bottom
            );
          })
          .map((el) => el.textContent),
      );
      assert.deepEqual(clipped, []);
      listed.push(...(await aside.allTextContents()));
      if (await btn("后一段路").isDisabled()) break;
      await tap("后一段路");
    } while (true);
  }
  const titles = books.filter((b) => b.level >= 3).map((b) => b.title);
  assert.deepEqual(
    listed.filter((title) => titles.includes(title)),
    titles,
  );
  await p
    .getByRole("button", { name: /第 101 站 · 四季观星台.*点我盖章/ })
    .tap();
  await waitForSave(p, "stamps.station-101");
  const firstStamp = (await state()).stamps["station-101"];
  assert(firstStamp);
  await p.locator(".chapter-seal.fresh-imprint").waitFor();
  await tap("彩虹桥上见");
  await tap("自己读");
  for (let i = 0; i < 3; i++) await tap("下一页");
  await shot("parade");
  await tap("读完啦");
  await btn("彩虹桥上见，再读一次").waitFor();
  await waitForSave(p, "stamps.book-parade");
  assert((await state()).stamps["book-parade"]);
  await p.goto(base + "#garden");
  await p.locator(".passport-book").waitFor();
  for (const name of ["晨光山水径", "字根魔法林", "烟火小镇街"]) {
    await p.locator(".passport-press button").filter({ hasText: name }).tap();
    const fresh = p.locator(".passport-sheet .fresh-imprint");
    assert.equal(await fresh.count(), 1);
    assert((await fresh.innerText()).includes(name));
  }
  await waitForSave(p, "stamps.station-71");
  assert.equal(await p.locator(".passport-imprint").count(), 5);
  assert.equal((await state()).stamps["station-101"], firstStamp);
  const save = await state();
  for (const b of books) save.stamps["book-" + b.id] ??= firstStamp - 1;
  for (const id of Object.keys(scenes))
    save.stamps["scene-" + id] = firstStamp - 2;
  await p.evaluate(
    ([k, v]) => (localStorage[k] = JSON.stringify(v)),
    [key, save],
  );
  await p.reload();
  await p.locator(".passport-sheet").waitFor();
  assert.equal(await p.locator(".passport-sheet .fresh-imprint").count(), 0);
  await p
    .locator(".passport-book")
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot("passport");
  const collected = [];
  do {
    collected.push(
      ...(await p.locator(".passport-imprint strong").allTextContents()),
    );
    if (await btn("下一页印章").isDisabled()) break;
    await tap("下一页印章");
  } while (true);
  assert.equal(collected.length, 39);
  assert.equal(new Set(collected).size, 39);
  assert.equal((await state()).stamps["station-101"], firstStamp);
  await tap("上一页印章");
  console.log(
    "L3–4 shelf, tap to read, trail, 4 chapter seals, 39 passport stamps OK",
  );
  await p.close();
}
async function check(width, height) {
  const { p, tap, state, btn, shot } = await profile(width, height);
  await shot("mail");
  await tap("新绘本寄到啦！");
  await btn("月亮下水了，读故事").waitFor();
  await shot("shelf");
  if (width === 390) {
    await p.locator(".story-cover:not(.open)").first().tap();
    await p.getByRole("dialog").waitFor();
    assert.equal(await p.locator(".journey").count(), 0);
    await p.waitForFunction(() =>
      window.events.some((e) => e.includes("/guides/gift-book-")),
    );
    await shot("locked");
    await tap("回书架");
  }
  await tap("月亮下水了，读故事");
  await p.waitForSelector('[data-highlighted="true"]');
  await shot("read");
  assert(
    await p.evaluate(
      () =>
        document.querySelector(".mini-book-controls").getBoundingClientRect()
          .bottom <= innerHeight,
    ),
    "controls off screen",
  );
  if (width === 390) {
    await tap("连续听");
    await p.getByText("第 2 / 4 页").waitFor({ timeout: 15000 });
    await p.locator(".mini-book-art").tap({ position: { x: 36, y: 36 } });
    assert.equal(await btn("连续听").getAttribute("aria-pressed"), "false");
    await tap("上一页");
  }
  await tap("自己读");
  await tap("点读字：日");
  await p.waitForFunction(() =>
    window.events.includes("/audio/letters/26085.m4a"),
  );
  await tap("点一点日出");
  await tap("下一页");
  await tap("退出绘本");
  await tap("回书架");
  await btn("月亮下水了，接着读").waitFor();
  await p.reload();
  await tap("月亮下水了，接着读");
  await p.getByText("第 2 / 4 页").waitFor();
  await exitActivity(p, "退出绘本");
  await toggleSound(p);
  await p.goto(base + "#books");
  await tap("月亮下水了，接着读");
  await tap("下一页");
  await tap("下一页");
  await tap("读完啦");
  await btn("月亮下水了，再读一次").waitFor();
  await waitForSave(p, "books.sun.readCount", 1);
  assert.equal((await state()).books.sun.readCount, 1);
  await p.goto(base + "#home");
  await tap("和小兔一起玩");
  await p.waitForSelector(".twin-stroke.is-difference");
  await shot("twins");
  assert.match(
    await p
      .locator(".twin-stroke.is-difference")
      .first()
      .getAttribute("data-testid"),
    /right-[23]/,
  );
  await tap("继续");
  await p.waitForSelector(".journey-step");
  await exitActivity(p);
  await tap("继续玩");
  await p.waitForSelector(".journey-step");
  assert.equal((await state()).learning.confusions.ri["mu-eye"], 2);
  await exitActivity(p);
  if (width === 390) await toggleSound(p);
  await p.goto(base + "#games");
  await btn("去动物农场").waitFor();
  await shot("worlds");
  if (width === 360) {
    await tap("去公园种花");
    await btn("一起出发").waitFor();
    assert(
      await p
        .locator(".world-back")
        .evaluate((el) => el.getBoundingClientRect().height <= 50),
      "休息按钮不应换行",
    );
    assert.equal(await p.locator(".park-status").isVisible(), false);
    await shot("park-intro");
    await exitActivity(p);
  }
  if (width === 390)
    for (const [id, scene] of Object.entries(scenes)) {
      await tap(scene.startLabel);
      await btn("一起出发").waitFor();
      await p.waitForFunction(
        (key) => window.events.includes("/audio/guides/" + key + ".m4a"),
        scene.introGuide,
      );
      assert.equal(await p.locator(".scene-status").isVisible(), false);
      await tap("一起出发");
      for (const [i, t] of Object.values(scene.interactions).entries()) {
        await btn(t.sourceLabel + "物件").waitFor();
        await p.waitForFunction(
          (key) => window.events.includes("/audio/guides/" + key + ".m4a"),
          t.guide,
        );
        assert.equal(
          await btn(t.sourceLabel + "物件").getAttribute("data-guide"),
          "0",
        );
        if (!i) await shot(id);
        await tap(t.sourceLabel + "物件");
        assert.equal(
          await btn(t.targetLabel + "目标").getAttribute("data-guide"),
          "0",
        );
        await tap(t.targetLabel + "目标");
        await btn("认一认这个字").waitFor();
        if (!i) {
          await p.reload();
          await tap(scene.resumeLabel);
          await btn("认一认这个字").waitFor();
          assert.equal((await state()).scenes[id].phase, "card");
        }
        await tap("认一认这个字");
        await tap("选字" + characters.find((c) => c.id === t.characterId).char);
      }
      await tap(scene.claim);
      await tap("玩好了");
      await btn(scene.visitLabel).waitFor();
      await waitForSave(p, "scenes." + id + ".phase", "complete");
      assert.equal((await state()).scenes[id].phase, "complete");
      assert.equal((await state()).daily.round.index, 0);
      assert(!(await state()).daily.done);
      console.log(id, "OK");
    }
  console.log(width, "mail, read aloud, resume, letter, twin review OK");
  await p.close();
}
try {
  if (process.env.BOOK_TIMING === "1") await measure();
  else {
    await checkReadings();
    await checkLibrary();
    for (const dims of [
      [390, 844],
      [360, 746],
      [1024, 768],
      [1280, 800],
    ])
      await check(...dims);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
