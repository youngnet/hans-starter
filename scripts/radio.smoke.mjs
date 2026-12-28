import { setupGarden, toggleSound } from "./smoke-helpers.mjs";
// 仅在隔离的浏览器存档中预置主题勋章，实播离线音频并检查连播、暂停和离开。
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const rhymes = JSON.parse(await readFile("src/data/rhymes.json", "utf8"));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const base = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const out = resolve(process.env.SMOKE_OUT || "output/radio-v3");
await mkdir(out, { recursive: true });
const errors = [];
const page = await browser.newPage({
  viewport: { width: 360, height: 746 },
  hasTouch: true,
  reducedMotion: "reduce",
});
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => {
  if (r.status() >= 400) errors.push(r.url());
});
const key = "little-hanzi-garden:v3";
page.setDefaultTimeout(8500);
const btn = (name) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true });
const tap = (name) => btn(name).tap();
const card = (name) =>
  page.locator(".rhythm-radio-card").filter({ hasText: name });
const shot = async (name) => {
  await page.screenshot({
    path: resolve(out, name + ".png"),
    animations: "disabled",
  });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
};
try {
  await page.addInitScript(() => {
    window.heard = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const path = new URL(this.src).pathname;
      if (path.includes("/rhymes/")) {
        window.voice = this;
        this.addEventListener("playing", () => window.heard.push(path), {
          once: true,
        });
      }
      return play.call(this);
    };
  });
  await page.goto(base + "#garden");
  await setupGarden(page);
  await page.locator(".rhythm-radio").waitFor();
  assert.equal(await page.locator(".rhythm-radio-card:disabled").count(), 1);
  await page.waitForFunction((k) => !!localStorage[k], key);
  await page.evaluate(
    ([k, songs]) => {
      const save = JSON.parse(localStorage[k]);
      for (const { id } of songs)
        save.learning.badges["theme-" + id] = { earnedAt: Date.now(), tier: 3 };
      save.settings.sound = false;
      localStorage[k] = JSON.stringify(save);
    },
    [key, rhymes],
  );
  await page.reload();
  await page.locator(".rhythm-radio").scrollIntoViewIfNeeded();
  assert.equal(
    await page.getByRole("button", { name: "小兔留声机" }).count(),
    0,
  );
  assert(
    await page
      .locator(".rhythm-radio-card-copy > *")
      .evaluateAll((els) =>
        els.every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
  );
  await shot("radio");
  await card(rhymes[0].title).tap();
  await tap("静音陪读");
  await page.getByText(/跟着亮起来的字念/).waitFor();
  await page.locator(".rhythm-radio-lines button").first().tap();
  assert.equal(
    await page.locator(".rhythm-radio-lines [aria-pressed=true]").count(),
    1,
  );
  await tap("关闭");
  await toggleSound(page);
  await card(rhymes[0].title).tap();
  assert.deepEqual(await page.evaluate(() => window.heard), []);
  await tap("播放童谣");
  await page.waitForFunction(() => window.heard.length === 2);
  await tap("暂停童谣");
  assert(await page.evaluate(() => window.voice.paused));
  await tap("继续听");
  await page.waitForFunction(() => window.heard.length === 3);
  assert(await page.evaluate(() => window.heard[1] === window.heard[2]));
  await tap("关闭");
  assert(await page.evaluate(() => window.voice.paused));
  await page.reload();
  await page.locator(".rhythm-radio").waitFor();
  assert.equal(await page.locator(".rhythm-radio-card:enabled").count(), 10);
  for (const { id, title } of rhymes) {
    await card(title).tap();
    await tap("播放童谣");
    await page.locator(".rhythm-radio-lines .is-speaking").waitFor();
    if (id === "park") await shot("player");
    await btn("播放童谣").waitFor({ timeout: 28000 });
    assert.deepEqual(
      await page.evaluate(() => window.heard.slice(-4)),
      [0, 1, 2, 3].map((n) => "/audio/rhymes/" + id + "-" + n + ".m4a"),
    );
    await tap("关闭");
    console.log(title, "OK");
  }
  await card(rhymes[0].title).tap();
  await tap("播放童谣");
  await page.waitForFunction(() => window.heard.length === 41);
  await page.evaluate(() => document.querySelector(".album-art").click());
  await page.getByText("声音被打断了，再试一次吧").waitFor();
  assert(await page.evaluate(() => window.voice.paused));
  assert.deepEqual(errors, []);
  console.log("10 首，40 句，开启声音、暂停续听、关闭、刷新和抢占 OK");
} finally {
  await browser.close();
}
