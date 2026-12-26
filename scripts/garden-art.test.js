import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import { characters, themes } from "../src/data/content";
import { CharacterPicture } from "../src/components/CharacterPicture";
import { themeArtwork } from "../src/pages/PageParts";
import recipe from "../assets/source/garden/prompts.json";
import { sceneFor, SoundScene } from "../src/activities/SpeakAlong/scenes";

it("六种跟读反馈使用独立的水彩主角及本机可解码的图片路径", () => {
  for (const [letter, id] of Object.entries({
    花: "bloom",
    风: "leaf",
    水: "ripple",
    鸟: "bird",
    火: "fire",
    鱼: "yu",
  })) {
    const html = renderToStaticMarkup(
      createElement(SoundScene, {
        scene: sceneFor(letter).name,
        celebrate: true,
      }),
    );
    expect(html).toContain("/assets/game/pieces/" + id + ".webp");
    expect(html).toContain("voice-spark");
  }
});

function checkWebp(path, width, height) {
  const bytes = readFileSync("public" + path);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.toString("ascii", 8, 16)).toBe("WEBPVP8 ");
  expect(bytes.readUInt32LE(4) + 8).toBe(bytes.length);
  expect(bytes.readUInt16LE(26) & 0x3fff, path).toBe(width);
  expect(bytes.readUInt16LE(28) & 0x3fff, path).toBe(height);
}
it("300 张字卡使用独立图示，所引用的水彩素材与裁剪清单双向匹配", () => {
  const references = new Set();
  const drawings = new Set();
  for (const item of characters) {
    const html = renderToStaticMarkup(
      createElement(CharacterPicture, { item }),
    );
    expect(html, item.char).not.toMatch(
      /undefined|NaN|<text|\p{Extended_Pictographic}/u,
    );
    for (const [, path] of html.matchAll(/href="([^"]+)"/g))
      references.add(path);
    drawings.add(html);
  }
  expect(drawings.size).toBe(300);
  const letters = recipe.sheets.flatMap((sheet) => Array.from(sheet.letters));
  expect(letters).toHaveLength(264);
  const files = characters
    .filter((c) => letters.includes(c.char))
    .map((c) => "/assets/pictures/" + c.id + ".webp");
  expect(files).toHaveLength(letters.length);
  expect(references).toEqual(new Set(files));
  for (const path of references) checkWebp(path, 256, 256);
});
it("十个主题封面和花园背景均本地可用", () => {
  expect(new Set(themes.map((t) => themeArtwork(t.id))).size).toBe(10);
  for (const { id } of themes) {
    const path = themeArtwork(id);
    if (path.endsWith(".webp")) checkWebp(path, 752, 470);
    else expect(readFileSync("public" + path).readUInt16BE(0)).toBe(0xffd8);
  }
  checkWebp("/assets/garden/garden.webp", 1536, 1024);
});

it("不支持 dvh 的 WebView 在平板和手机布局下都能保留首页的 vh 高度", () => {
  const style = document.createElement("style");
  style.textContent = readFileSync("src/pages/GardenHome/home.css", "utf8");
  document.head.append(style);
  const rules = [...style.sheet.cssRules];
  style.remove();

  // 旧 WebView 会跳过 @supports 内的声明，直接使用媒体查询里的高度。
  for (const width of [850, 740]) {
    const mediaRules = rules
      .filter((rule) => rule.media?.mediaText.includes(`max-width: ${width}px`))
      .flatMap((rule) => [...rule.cssRules]);
    const supported = mediaRules
      .filter((rule) => rule.conditionText === "(height: 100dvh)")
      .flatMap((rule) => [...rule.cssRules]);
    const height = (list) =>
      list
        .filter((rule) => rule.selectorText === ".garden-home")
        .map((rule) => rule.style.getPropertyValue("min-height"))
        .filter(Boolean)
        .at(-1);
    expect(height(mediaRules), `max-width: ${width}px`).toMatch(
      /100vh.*env\(safe-area-inset-bottom\)/,
    );
    expect(height(supported)).toBe(
      height(mediaRules).replace("100vh", "100dvh"),
    );
  }
});

it("首页用小图集显示衣架和地标，保留透明通道和网格比例", () => {
  for (const [name, columns] of [
    ["wardrobe", 4],
    ["landmarks", 3],
  ]) {
    const bytes = readFileSync(`public/assets/garden/${name}-small.webp`);
    expect(bytes[20] & 16).toBe(16);
    expect(bytes.readUIntLE(24, 3) + 1).toBe(192 * columns);
    expect(bytes.readUIntLE(27, 3) + 1).toBe(192 * 4);
  }
});

it("水彩角色、衣橱和花园的发布资源保留透明通道，原稿单独保存", () => {
  for (const id of ["rabbit", "wardrobe", "landmarks", "meadow"]) {
    const png = readFileSync("assets/source/garden/" + id + ".png");
    const webp = readFileSync("public/assets/garden/" + id + ".webp");
    expect(webp.toString("ascii", 8, 12)).toBe("WEBP");
    expect(webp.length).toBeLessThan(png.length);
    if (id !== "meadow") {
      expect(webp.toString("ascii", 12, 16)).toBe("VP8X");
      expect(webp[20] & 16).toBe(16);
      expect(webp.readUIntLE(24, 3) + 1).toBe(png.readUInt32BE(16));
      expect(webp.readUIntLE(27, 3) + 1).toBe(png.readUInt32BE(20));
    }
  }
});

it("五个场景只引用带透明通道的水彩物件，跟读的六个主角均可用", () => {
  const scenes = JSON.parse(readFileSync("src/data/scenes.json", "utf8"));
  const ids = new Set([
    "full-can",
    "bud",
    "bloom",
    "drop",
    "ripple",
    "leaf",
    "bird",
    "fire",
  ]);
  for (const scene of Object.values(scenes)) {
    for (const task of Object.values(scene.interactions)) {
      ids.add(task.art === "log" ? "log" : task.source);
      ids.add(task.target);
      if (task.alternative) ids.add(task.alternative);
    }
  }
  const sheets = JSON.parse(
    readFileSync("assets/source/scenes/prompts.json", "utf8"),
  );
  const items = sheets.flatMap((sheet) => sheet.tiles);
  expect([...ids].sort()).toEqual(items.sort());
  for (const id of ids) {
    const webp = readFileSync("public/assets/game/pieces/" + id + ".webp");
    expect(webp.toString("ascii", 12, 16), id).toBe("VP8X");
    expect(webp[20] & 16, id).toBe(16);
  }
});
