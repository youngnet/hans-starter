import {
  setupGarden,
  waitForSave,
  exitActivity,
  answerParentQuestion,
} from "./smoke-helpers.mjs";
// 使用 Chromium 虚拟音频设备和本地合成波形，不接触宿主机麦克风。
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const url = process.env.JOURNEY_BASE_URL || "http://127.0.0.1:5173";
const output = resolve(process.env.SMOKE_OUT || "output/speak-along-v3");
await mkdir(output, { recursive: true });
const input = resolve(output, "virtual-input.wav");
const rate = 44100;
const data = Buffer.alloc(rate * 2 * 3);
for (let i = rate; i < rate * 1.8; i++) {
  const t = i / rate;
  data.writeInt16LE(
    Math.round(
      11500 *
        Math.sin(2 * Math.PI * 337 * t) *
        (0.75 + 0.25 * Math.sin(2 * Math.PI * 6 * t)),
    ),
    i * 2,
  );
}
const header = Buffer.alloc(44);
header.write("RIFF");
header.writeUInt32LE(data.length + 36, 4);
header.write("WAVEfmt ", 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(rate, 24);
header.writeUInt32LE(rate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(data.length, 40);
await writeFile(input, Buffer.concat([header, data]));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-file-for-fake-audio-capture=" + input,
  ],
});
const errors = [];
async function check(width, height) {
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    reducedMotion: width === 360 ? "reduce" : "no-preference",
    permissions: ["microphone"],
  });
  p.setDefaultTimeout(8500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith(url) || !["GET", "HEAD"].includes(r.method()))
      errors.push(r.method() + " " + r.url());
  });
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  await p.addInitScript(() => {
    const devices = navigator.mediaDevices;
    const get = devices.getUserMedia.bind(devices);
    window.streams = [];
    window.played = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => window.played.push(new URL(this.src).pathname),
        { once: true },
      );
      return play.call(this);
    };
    devices.getUserMedia = async (constraints) => {
      if (constraints.video || constraints.audio !== true)
        throw new Error("Invalid media request");
      const media = await get(constraints).catch((e) => {
        window.micError = e.name + " " + e.message;
        throw e;
      });
      window.streams.push(media);
      return media;
    };
    window.fakeInput = devices.getUserMedia;
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const tap = (name) => button(name).tap();
  const snapshot = () =>
    p.evaluate(() => {
      const snapshot = JSON.parse(
        localStorage.getItem("little-hanzi-garden:v3"),
      );
      // 跟读只消耗前台陪伴时间，不产生学习或录音记录。
      for (const [day, entry] of Object.entries(snapshot.learning.days)) {
        delete entry.seconds;
        if (!entry.sessions && !entry.ids.length)
          delete snapshot.learning.days[day];
      }
      return snapshot;
    });
  const shot = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    if (await p.locator(".is-alive .voice-illustration").count()) {
      await p
        .locator(".is-alive .voice-illustration")
        .evaluate((el) =>
          Promise.all(
            el
              .getAnimations({ subtree: true })
              .map((animation) => animation.finished),
          ),
        );
    }
    await p.screenshot({ path: resolve(output, width + "-" + name + ".png") });
    const fit = await p.evaluate(() => {
      const el = document.querySelector(".speak-dialog[open]");
      return (
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        (!el ||
          (el.scrollWidth <= el.clientWidth + 1 &&
            el.scrollHeight <= el.clientHeight + 1))
      );
    });
    assert(fit, name + " overflow " + width);
  };
  const released = async () =>
    assert(
      await p.evaluate(() =>
        window.streams.every((s) =>
          s.getTracks().every((t) => t.readyState === "ended"),
        ),
      ),
      "麦克风没有释放",
    );
  await p.goto(url);
  await setupGarden(p);
  await tap("认识日");
  await tap("开口跟读");
  await p.getByText(/轮到你啦/).waitFor();
  assert.equal(await button("检测音量").count(), 0);
  assert.equal(await p.evaluate(() => window.streams.length), 0);
  await shot("self");
  await tap("读好了");
  await exitActivity(p);
  await openParents();
  const permission = p.getByRole("switch", { name: "跟读时允许检测音量" });
  await permission.tap();
  await p
    .locator('button[aria-label="跟读时允许检测音量"][aria-checked="true"]')
    .waitFor();
  await waitForSave(p, "settings.enableMicrophone", true);
  await released();
  await tap("管理汉字");
  await tap("选择花");
  await tap("一起学");
  await button("开口跟读").waitFor();
  const initial = await snapshot();
  await shot("entry");
  await tap("开口跟读");
  await p.waitForFunction(() => window.played.includes("/audio/hua.m4a"));
  await shot("ready");
  assert.equal(await p.evaluate(() => window.streams.length), 1);
  await released();
  await tap("检测音量");
  await p
    .getByRole("meter")
    .waitFor()
    .catch(async (e) => {
      console.error(
        await p.locator(".voice-status").innerText(),
        await p.evaluate(() => [window.micError, window.streams.length]),
        errors,
      );
      throw e;
    });
  await shot("listening");
  await p.getByText("小花开啦！").waitFor();
  await released();
  await p.waitForFunction(() =>
    window.played.includes("/audio/guides/speak-flower.m4a"),
  );
  await p.waitForFunction(
    () =>
      document.querySelector(".voice-petal")?.getBoundingClientRect().height >
      25,
  );
  await shot("heard");
  assert.deepEqual(await snapshot(), initial);
  await tap("听示范");
  assert.equal(await p.evaluate(() => window.streams.length), 2);
  await tap("检测音量");
  await p.getByRole("meter").waitFor();
  await tap("停止跟读");
  await released();
  await tap("检测音量");
  await p.getByRole("meter").waitFor();
  await p.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "hidden");
  });
  await button("继续玩").waitFor();
  await released();
  await tap("继续玩");
  await button("开口跟读").waitFor();
  assert.equal(await p.evaluate(() => window.streams.length), 4);
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("", "NotAllowedError");
    };
  });
  await tap("开口跟读");
  await tap("检测音量");
  await p.getByText(/自己读一读，读好了就点勾/).waitFor();
  await shot("denied");
  await tap("读好了");
  assert.deepEqual(await snapshot(), initial);
  await exitActivity(p);
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = window.fakeInput;
  });
  async function readAloud(scene, shape) {
    await tap("开口跟读");
    await tap("检测音量");
    await p.waitForFunction(
      (name) => window.played.includes("/audio/guides/speak-" + name + ".m4a"),
      scene,
    );
    await released();
    await p
      .locator(".is-alive " + shape)
      .first()
      .waitFor({ state: "attached" });
    await shot(scene);
    await tap("读好了");
    await exitActivity(p);
  }
  await tap("认识日");
  await readAloud("bubbles", ".voice-bubble");
  async function openParents() {
    await tap("家长专区");
    await answerParentQuestion(p);
    await tap("进入家长专区");
  }
  if (width === 390) {
    for (const [letter, scene, shape] of [
      ["风", "wind", ".voice-leaf"],
      ["水", "water", ".voice-ring"],
      ["鸟", "bird", ".voice-bird"],
      ["火", "fire", ".voice-flame"],
      ["鱼", "fish", ".voice-fish"],
    ]) {
      await openParents();
      await tap("管理汉字");
      await tap("选择" + letter);
      await tap("一起学");
      await readAloud(scene, shape);
    }
  }
  await tap("认识日");
  await tap("开口跟读");
  await button("检测音量").waitFor();
  await p.context().clearPermissions();
  const n = await p.evaluate(() => window.streams.length);
  await tap("检测音量");
  await p.getByText(/自己读一读，读好了就点勾/).waitFor();
  assert.equal(await p.evaluate(() => window.streams.length), n);
  await tap("读好了");
  await exitActivity(p);
  await openParents();
  await p.getByRole("switch", { name: "开口跟读" }).tap();
  await tap("设置好了，继续陪伴");
  await tap("认识日");
  await button("动手玩").waitFor();
  assert.equal(await button("开口跟读").count(), 0);
  console.log(
    width,
    height,
    "OK. Demo, synthetic input, voice response, cancel, background, denied permission, parent setting and unchanged progress.",
  );
  await p.close();
}
try {
  for (const dims of [
    [390, 844],
    [360, 746],
    [1024, 768],
    [1280, 800],
  ])
    await check(...dims);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
