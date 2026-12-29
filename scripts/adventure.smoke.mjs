import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setupGarden, waitForSave } from "./smoke-helpers.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const root = resolve("output/star-isle");
const {
  friends,
  items,
  sights,
  plot,
  play: actions,
} = JSON.parse(await readFile("godot/adventure/island.json", "utf8"));
const characters = JSON.parse(
  await readFile("src/data/characters.json", "utf8"),
);
const char = (id) => characters.find((c) => c.id === items[id].id).char;
await mkdir(root, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--enable-unsafe-swiftshader"],
});

async function play(width, height, touch, all = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    deviceScaleFactor: touch ? 2 : 1,
    reducedMotion: touch ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(11000);
  const errors = [],
    engine = [],
    tracks = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      /SCRIPT ERROR|Shader compilation failed|Program linking failed/.test(
        message.text(),
      )
    )
      errors.push(message.text());
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/\.(wasm|pck)$/.test(url.pathname)) engine.push(url);
    if (url.pathname.startsWith("/audio/")) tracks.push(url.pathname);
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && /\/(adventure|audio)\//.test(res.url()))
      errors.push(res.url());
  });
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    window.attempts = [];
    window.spoken = [];
    HTMLMediaElement.prototype.play = function () {
      window.attempts.push(new URL(this.src).pathname);
      this.addEventListener(
        "playing",
        () => window.spoken.push(new URL(this.src).pathname),
        { once: true },
      );
      return play.call(this);
    };
  });
  const name = width + "x" + height;
  const shot = async (label) => {
    await page.waitForTimeout(180);
    await page.screenshot({
      path: resolve(root, name + "-" + label + ".png"),
      scale: "css",
    });
  };
  const button = (n, scope = page) =>
    scope.getByRole("button", { name: n, exact: typeof n === "string" });
  const press = (n, scope) =>
    touch ? button(n, scope).tap() : button(n, scope).click();
  const modal = page.locator("dialog[open]");
  const choose = (n) => press(n, modal);
  // 记录 play()，即使缓存命中或语音被下一次点击打断，也能发现误读。
  const mark = () => page.evaluate(() => window.attempts.length);
  const attemptsSince = (since) =>
    page.evaluate((i) => window.attempts.slice(i), since);
  const quietSince = async (since) => assert.deepEqual(await attemptsSince(since), []);
  const hearOnce = async (since, word) => {
    const path = "/audio/island/words/" + word + ".m4a";
    await page.waitForFunction((path) => window.spoken.includes(path), path);
    assert.deepEqual(await attemptsSince(since), [path]);
  };
  const stage = page.locator("main.adventure");
  const canvas = page.frameLocator("iframe[title=星灯岛]").locator("canvas");
  const snapshot = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("little-hanzi-garden:v3")),
    );
  const inside = async () => {
    await page
      .locator('.adventure[data-status="ready"]')
      .waitFor({ timeout: 46000 });
    await canvas.waitFor();
    await page.waitForTimeout(450);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const box = await canvas.boundingBox();
    const view = page.viewportSize();
    assert.ok(
      box &&
        Math.abs(box.width - view.width) < 1 &&
        Math.abs(box.height - view.height) < 1,
    );
  };
  const point = (x, y) =>
    touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  const world = (x, y, cx = 640, cy = 543) => {
    const { width: w, height: h } = page.viewportSize();
    const z = Math.min(w / 304, h / 330, Math.max(w / 548, h / 465));
    return point(w / 2 + (x - cx) * z, h / 2 + (y - cy) * z);
  };
  const grid = async (col, row) => {
    const field = await page.locator(".isle-safe").boundingBox();
    const w = plot.width * plot.cellWidth,
      h = plot.height * plot.cellHeight;
    const zoom = Math.min(field.width / (w + 22), field.height / (h + 26));
    return [
      field.x + field.width / 2 + ((col + 0.5) * plot.cellWidth - w / 2) * zoom,
      field.y +
        field.height / 2 +
        ((row + 0.5) * plot.cellHeight - h / 2) * zoom,
    ];
  };
  const at = async (id, col, row) => {
    await page.waitForFunction(
      ({ id, col, row }) =>
        JSON.parse(
          localStorage.getItem("little-hanzi-garden:v3"),
        ).adventure.layout.some(
          (p) => p.id === id && p.col === col && p.row === row,
        ),
      { id, col, row },
    );
  };
  const answer = async (id, wrong = false) => {
    await modal.getByText("一起读一读").waitFor();
    await choose("找一找");
    if (wrong) {
      const buttons = modal.locator(".isle-choices button");
      const index = (await buttons.allTextContents()).findIndex(
        (c) => c !== char(id),
      );
      await buttons.nth(index).click();
      await modal.getByText(/再看看/).waitFor();
      assert.equal((await snapshot()).adventure.gifts.includes(id), false);
    }
    await choose("选" + char(id));
    await modal.getByText(/收到礼物|又多一座/).waitFor();
  };
  async function leave(origin) {
    await press("返回上一页");
    await choose("继续玩");
    await press("返回上一页");
    await choose("回" + origin);
    await stage.waitFor({ state: "detached" });
    assert.equal(await page.locator("iframe[title=星灯岛]").count(), 0);
  }

  async function explore() {
    // 从每个落脚点实际点风景，避免底图、前景和浮动控件变化后遮住某个字。
    const stops = [
      ["home", "road", 640, 471],
      ["fox", "flowers", 553, 254],
      ["home", "gate", 636, 377],
      ["deer", "woods", 103, 431],
      ["home", "leaves", 421, 411],
      ["cat", "rock", 1036, 656],
      ["home", "grass", 485, 482],
      ["bear", "shop", 526, 857],
      ["home", "bridge", 381, 553],
    ];
    // 手机上也走一次回家、点小路的流程。
    for (const [zone, key, x, y] of all ? stops : stops.slice(0, 1)) {
      const friend = friends[zone];
      if ((await snapshot()).adventure.zone !== zone) {
        await press("地图");
        await choose(friend ? "找" + friend.word : "回小兔家");
        if (friend) await choose("关闭");
        await page.waitForTimeout(350);
      }
      if (friend)
        await world(x, y, friend.x, friend.y - (zone === "fox" ? 39 : 20));
      else await world(x, y);
      await button("读一读，" + sights[key].word).waitFor();
      await page.waitForFunction(
        (id) =>
          JSON.parse(
            localStorage.getItem("little-hanzi-garden:v3"),
          ).adventure.discovered.includes(id),
        key,
      );
    }
  }

  try {
    await page.goto(base);
    await setupGarden(page);
    const before = await snapshot();
    await button("家园冒险").waitFor();
    assert.equal(engine.length, 0);
    const start = Date.now();
    await press("家园冒险");
    await inside();
    const ms = Date.now() - start;
    for (const ext of [".wasm", ".pck"])
      assert.ok(engine.some((url) => url.pathname.endsWith(ext)));
    assert.ok(engine.every((url) => url.origin === new URL(base).origin));
    await shot("home");
    await page.waitForFunction(() =>
      window.spoken.includes("/audio/island/welcome.m4a"),
    );
    const rabbit = await mark();
    await world(640, 555);
    await waitForSave(page, "adventure.discovered.0", "rabbit");
    await quietSince(rabbit);
    await press("读一读，白兔");
    await hearOnce(rabbit, "tu-rabbit-1");
    await choose("关闭");
    const house = await mark();
    await world(576, 481);
    await modal.getByText("一起读一读").waitFor();
    await quietSince(house);
    await choose("读一读，房，房子");
    await hearOnce(house, "fang-1");
    await shot("house");
    await choose("关闭");
    const walk = await mark();
    // 点房子已经让小兔挪了位置，先借地图回到家门口。
    await press("地图");
    await choose("找狐狸");
    await choose("关闭");
    await explore();
    await press("地图");
    await shot("map");
    await choose("找狐狸");
    await modal.getByText("风铃坡").waitFor();
    await shot("fox");
    await choose("关闭");
    await page.waitForTimeout(500);
    await shot("hills");
    await world(584, 15, 640, 135);
    await button("读一读，大海").waitFor();
    await quietSince(walk);
    await press("读一读，大海");
    await hearOnce(walk, "hai-0");
    await shot("sea");
    await choose("关闭");
    const wind = await mark();
    // 点风车左上角的「风」字牌。
    await world(516, 112, 640, 135);
    await modal.getByText("一起读一读").waitFor();
    await hearOnce(wind, "feng-0");
    await shot("learn");
    await answer("mill", true);
    const design = await mark();
    await choose("回家布置");
    await page.waitForTimeout(350);
    await shot("design");
    await point(...(await grid(3, 1)));
    await at("mill", 3, 1);
    await press("翻面");
    await page.waitForFunction(
      () =>
        JSON.parse(
          localStorage.getItem("little-hanzi-garden:v3"),
        ).adventure.layout.at(-1).flipped,
    );
    if (touch) {
      await page.setViewportSize({ width: height, height: width });
      await page.waitForTimeout(800);
      await shot("rotated");
      await point(...(await grid(1, 3)));
      await page.locator('[aria-label="再听，椅子"]').waitFor();
      await point(...(await grid(0, 4)));
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(800);
    } else {
      await page.mouse.move(...(await grid(1, 3)));
      await page.mouse.down();
      await page.mouse.move(...(await grid(0, 4)), { steps: 9 });
      await page.mouse.up();
    }
    await at("chair", 0, 4);
    await press("收起");
    await waitForSave(page, "adventure.layout.length", 4);
    await press("物品");
    await choose("布置椅子");
    await page.waitForTimeout(300);
    await point(...(await grid(1, 3)));
    await at("chair", 1, 3);
    await press("完成");
    await press("变成夜晚");
    await waitForSave(page, "adventure.night", true);
    await shot("night");
    await quietSince(design);
    await press("听音找物");
    await page.waitForTimeout(350);
    await page.waitForFunction(() =>
      window.spoken.includes("/audio/island/search.m4a"),
    );
    const p = (await snapshot()).adventure;
    const prompt = await page.locator(".isle-prompt b").innerText();
    const target = p.layout.find((obj) => char(obj.id) === prompt);
    const wrong = p.layout.find((obj) => obj.id !== target.id);
    await point(...(await grid(wrong.col, wrong.row)));
    await page.getByText("再试一试").waitFor();
    await shot("search");
    await point(...(await grid(target.col, target.row)));
    await waitForSave(page, "adventure.found.0", target.id);
    await choose("回家逛逛");
    await press("变成白天");
    await waitForSave(page, "adventure.night", false);

    if (all) {
      await page.locator('iframe[title="星灯岛"]').evaluate((frame) => {
        frame.addEventListener("adventure", (e) => {
          if (e.detail?.type === "riding")
            frame.dataset.riding = e.detail.value;
        });
      });
      for (const friend of Object.values(friends)) {
        await press("地图");
        await choose("找" + friend.word);
        for (const id of friend.gifts.filter((id) => id !== "mill")) {
          if (!(await modal.isVisible())) await press(friend.word);
          await choose("认识" + items[id].word);
          await answer(id);
          if (id === friend.gifts.at(-1)) {
            await shot("won-" + friend.bonus);
            await choose("回家布置");
            await press("帮我摆");
            await press("完成");
            await press("汉字图鉴");
            const ride = {
              wheel: "星星摩天轮",
              pony: "木马",
              swing: "月牙秋千",
              balloon: "热气球",
            }[friend.bonus];
            await choose("看看" + ride);
            const riding = await mark();
            await choose("玩一玩");
            await page
              .locator('iframe[data-riding="' + friend.bonus + '"]')
              .waitFor();
            await page.waitForTimeout(700);
            await shot("ride-" + friend.bonus);
            await quietSince(riding);
          } else await choose("继续逛逛");
        }
      }
      await waitForSave(page, "adventure.gifts.length", 12);
      const bonusKeys = Object.values(friends).map((f) => f.bonus);
      for (const [id, verb] of Object.entries(actions)) {
        if (bonusKeys.includes(id)) continue;
        if (!(await snapshot()).adventure.layout.some((obj) => obj.id === id)) {
          await press("布置");
          await choose("布置" + items[id].word);
          await press("帮我摆");
          await press("完成");
        }
        await press("汉字图鉴");
        await choose("看看" + items[id].word);
        const riding = await mark();
        await choose(verb);
        await page.locator('iframe[data-riding="' + id + '"]').waitFor();
        await shot("play-" + id);
        await quietSince(riding);
      }
      const book = await mark();
      await press("汉字图鉴");
      await shot("album");
      await choose(/^岛上发现/);
      assert.deepEqual(
        (await snapshot()).adventure.discovered.sort(),
        [...Object.keys(friends), ...Object.keys(sights)].sort(),
      );
      await shot("discoveries");
      await choose("关闭");
      await quietSince(book);
    }
    const saved = (await snapshot()).adventure;
    assert.equal(saved.gifts.length, all ? 12 : 1);
    await leave("花园");
    await page.goto(base + "/#games");
    await page.reload();
    await press("家园冒险");
    await inside();
    await shot("reload");
    const after = await snapshot();
    assert.deepEqual(after.adventure, saved);
    assert.deepEqual(after.learning.progress, before.learning.progress);
    assert.deepEqual(after.scenes, before.scenes);
    await leave("游乐场");
    assert.ok(tracks.includes("/audio/island/words/feng-0.m4a"));
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        viewport: name,
        ms,
        gifts: saved.gifts.length,
        furniture: saved.layout.length,
        soundRequests: tracks.length,
      }),
    );
  } catch (e) {
    console.error(
      name,
      errors,
      (await stage.count()) ? await stage.innerText() : page.url(),
    );
    await shot("failure");
    throw e;
  } finally {
    await page.close();
  }
}

try {
  if (!process.env.ISLAND_TOUCH_ONLY) await play(1060, 748, false, true);
  await play(390, 844, true);
  await play(844, 390, true);
} finally {
  await browser.close();
}
