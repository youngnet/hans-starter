import { setupGarden, waitForSave } from "./smoke-helpers.mjs";
// 仅在独立浏览器上下文里构造首批 v3 备份，覆盖真机已有胸针和全进度两种情形。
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
const out = resolve(process.env.SMOKE_OUT || "output/wardrobe-v3");
await mkdir(out, { recursive: true });
const ids = JSON.parse(await readFile("src/data/characters.json", "utf8")).map(
  (c) => c.id,
);
const key = "little-hanzi-garden:v3";

// 取动作中间帧，转回各自的关节坐标系，检查帽子、衣领和风车柄有没有滑动。
async function checkJoints(page, mood, reduced) {
  const actor = page.locator(`.wardrobe-mirror [data-mood="${mood}"]`);
  await actor.waitFor();
  const result = await actor.evaluate((root) => {
    const matrix = (selector) => root.querySelector(selector).getScreenCTM();
    const local = (layer, slot) => {
      const sprite = matrix(`[data-slot="${slot}"] image`);
      const { a, b, c, d, e, f } = matrix(layer).inverse().multiply(sprite);
      return [a, b, c, d, e, f];
    };
    const clips = root.getAnimations({ subtree: true });
    clips.forEach((clip) => clip.pause());
    const samples = [0, 0.25, 0.5, 0.65, 0.9].map((progress) => {
      for (const clip of clips)
        clip.currentTime = clip.effect.getTiming().duration * progress;
      return [
        ...local(".rabbit-head", "head"),
        ...local(".rabbit-costume", "neck"),
        ...local(".rabbit-paw", "held"),
      ];
    });
    const drift = Math.max(
      ...samples.flatMap((frame) =>
        frame.map((value, i) => Math.abs(value - samples[0][i])),
      ),
    );
    clips.forEach((clip) => clip.play());
    return { drift, motions: clips.map((clip) => clip.animationName) };
  });
  assert.ok(result.drift < 0.01, `${mood} drift: ${result.drift}`);
  if (reduced) assert.deepEqual(result.motions, []);
  else {
    assert.ok(result.motions.includes("rabbit-spin"));
    if (mood === "wave") assert.ok(result.motions.includes("rabbit-wave"));
    if (mood === "idle") assert.ok(result.motions.includes("rabbit-nod"));
  }
}

async function check(width, height) {
  const reducedMotion = width === 360 ? "reduce" : "no-preference";
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    reducedMotion,
  });
  p.setDefaultTimeout(4300);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const tap = async (name) => button(name).tap();
  const shot = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({
      path: resolve(out, width + "-" + name + ".png"),
      animations: "disabled",
    });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name + " viewport",
    );
  };
  const state = () =>
    p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  try {
    await p.goto(base);
    await setupGarden(p);
    await button("小兔衣橱").waitFor();
    await tap("小兔衣橱");
    await tap("试戴小草帽");
    await shot("try");
    await tap("颈饰");
    await tap("试戴小黄雨衣");
    await tap("手持");
    await tap("试戴小风车");
    await shot("outfit");
    for (const mood of ["idle", "wave", "happy", "walk", "think", "pour"]) {
      await checkJoints(p, mood, reducedMotion === "reduce");
      await tap("换个动作");
    }
    await tap("关闭");
    const { wardrobe, gardenDecor, magicDiscoveries, ...old } = await state();
    assert.deepEqual(wardrobe.equipped, {});
    old.learning.parentKnown = ids;
    old.settings.sound = false;
    await p.evaluate(
      ([k, v]) => localStorage.setItem(k, JSON.stringify(v)),
      [key, { ...old, flowerEquipped: true, flowerUnlocked: true }],
    );
    await p.reload();
    await p.locator(".garden-bunny [data-accessory=flower]").waitFor();
    assert.equal((await state()).wardrobe.unlocked.length, 14);
    await tap("小兔衣橱");
    for (const [tab, names] of [
      [
        "头饰",
        [
          "戴上小花环",
          "戴上画家贝雷帽",
          "戴上厨师帽",
          "戴上星月冠",
          "戴上小草帽",
        ],
      ],
      [
        "颈饰",
        [
          "戴上蝴蝶结",
          "背上星星书包",
          "穿上小黄雨衣",
          "戴上小花胸针",
          "戴上小红围巾",
        ],
      ],
      ["手持", ["拿起小风车", "拿起星星棒", "拿起彩虹伞", "拿起小放大镜"]],
    ]) {
      await tap(tab);
      for (const name of names) {
        await tap(name);
        if (width === 390 || name === "拿起小放大镜") await shot(name);
      }
    }
    await tap("关闭");
    await p.reload();
    await button("逛秘密花园").waitFor();
    assert.deepEqual((await state()).wardrobe.equipped, {
      neck: "scarf",
      head: "straw",
      held: "lens",
    });
    assert.equal(await p.locator(".garden-bunny .wearable").count(), 3);
    await shot("home");
    await tap("逛秘密花园");
    assert.equal(await p.locator(".meadow-spot").count(), 10);
    for (const name of [
      "野花丛",
      "彩蝶",
      "小风车",
      "锦鲤池",
      "小秋千",
      "树屋灯笼",
      "红苹果树",
      "花间茶桌",
      "小鸟音乐屋",
      "彩虹拱门",
    ]) {
      await tap(name);
      assert.equal(
        await p.locator(".meadow-spot.playing").getAttribute("aria-label"),
        name,
      );
      if (reducedMotion === "reduce")
        assert.equal(
          await p
            .locator(".meadow")
            .evaluate(
              (el) =>
                el
                  .getAnimations({ subtree: true })
                  .filter((a) => a.effect.getTiming().duration > 10).length,
            ),
          0,
        );
    }
    await shot("meadow");
    await tap("关闭");
    await p
      .locator("button:visible")
      .filter({ hasText: "探险地图" })
      .first()
      .tap();
    await tap("游乐场");
    await tap("汉字积木魔法台");
    await button("积木木").waitFor();
    await shot("magic");
    const piece = button("积木木");
    await piece.dragTo(p.locator(".magic-workbench-table"));
    assert.equal(
      await p.locator(".magic-workbench-slots .is-filled").count(),
      1,
    );
    await tap("积木木");
    await button("再搭一次").waitFor();
    await shot("success");
    await waitForSave(p, "magicDiscoveries.length", 1);
    assert.deepEqual((await state()).magicDiscoveries, ["林"]);
    await tap("再搭一次");
    await tap("积木月");
    await tap("积木日");
    await tap("再搭一次");
    await tap("积木人");
    await tap("积木木");
    await tap("再搭一次");
    await tap("积木口");
    await tap("积木鸟");
    await tap("再搭一次");
    await tap("积木木");
    await tap("积木木");
    for (const [first, second] of ["林木", "目手", "子木", "土口", "子女"]) {
      await tap("再搭一次");
      await tap("积木" + first);
      await tap("积木" + second);
    }
    await p.reload();
    await tap("查看奇遇发现");
    await shot("cards");
    assert.equal(await p.locator(".magic-workbench-cards article").count(), 9);
    await tap("关闭");
    await tap("退出魔法台");
    await button("汉字积木魔法台").waitFor();
    assert.deepEqual((await state()).magicDiscoveries, [
      "林",
      "明",
      "休",
      "鸣",
      "森",
      "看",
      "李",
      "吐",
      "好",
    ]);
    // 魔法台只累计前台陪伴秒数，不能生成答题或通关记录。
    await p.waitForFunction(
      (k) =>
        Object.values(JSON.parse(localStorage[k]).learning.days).some(
          (day) => day.seconds > 0,
        ),
      key,
    );
    const { days, ...learning } = (await state()).learning;
    for (const day of Object.values(days)) {
      assert.ok(Number.isInteger(day.seconds) && day.seconds > 0);
      assert.deepEqual(day, { ids: [], sessions: 0, seconds: day.seconds });
    }
    assert.deepEqual({ ...learning, days: {} }, old.learning);
    assert.deepEqual(errors, []);
    console.log(
      width,
      "v3 穿戴升级，14 件配饰，10 地标，积木拖放、发现卡去重与重载通过",
    );
  } catch (e) {
    await shot("fail");
    console.log(errors, await p.locator("body").innerText());
    throw e;
  } finally {
    await p.close();
  }
}
try {
  for (const size of [
    [390, 844],
    [360, 746],
    [1024, 768],
  ])
    await check(...size);
} finally {
  await browser.close();
}
