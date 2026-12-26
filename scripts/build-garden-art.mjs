/**
 * 从通过目检的原稿切图。所有坐标按图集宽高的比例换算。
 * 运行 HANS_FFMPEG=/path/to/ffmpeg node scripts/build-garden-art.mjs
 */
import { readFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
const source = resolve(root, "assets/source/garden");
const output = resolve(root, "public/assets");
const ffmpeg = process.env.HANS_FFMPEG || "ffmpeg";
const recipe = JSON.parse(
  readFileSync(resolve(source, "prompts.json"), "utf8"),
);
const characters = JSON.parse(
  readFileSync(resolve(root, "src/data/characters.json"), "utf8"),
);
const byLetter = new Map(characters.map((c) => [c.char, c.id]));
for (const sub of ["garden", "pictures"])
  mkdirSync(resolve(output, sub), { recursive: true });
function encode(name, filter, target, quality = 86) {
  execFileSync(ffmpeg, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-y",
    "-i",
    resolve(source, name + ".png"),
    "-vf",
    filter,
    "-frames:v",
    "1",
    "-c:v",
    "libwebp",
    "-quality",
    String(quality),
    resolve(output, target + ".webp"),
  ]);
}
function tile(x, y, w, h, inset = 0) {
  return (
    "crop=iw/" +
    w +
    "-" +
    2 * inset +
    ":ih/" +
    h +
    "-" +
    2 * inset +
    ":iw*" +
    x +
    "/" +
    w +
    "+" +
    inset +
    ":ih*" +
    y +
    "/" +
    h +
    "+" +
    inset
  );
}
// 首页仅展示小图标，试戴和进入花园后再使用原尺寸图集。
for (const [name, columns] of [
  ["landmarks", 3],
  ["wardrobe", 4],
]) {
  encode(
    name,
    `scale=${columns * 192}:768:flags=lanczos`,
    `garden/${name}-small`,
    90,
  );
}
if (process.argv.includes("--thumbnails-only")) process.exit(0);

for (const name of ["rabbit", "wardrobe", "landmarks", "meadow"]) {
  encode(name, "null", "garden/" + name, 90);
}
if (process.argv.includes("--companions-only")) process.exit(0);

const covers = [
  "family",
  "numbers",
  "weather",
  "food",
  "home",
  "actions",
  "opposites",
  "album",
];
for (const [i, theme] of covers.entries()) {
  encode(
    "themes" + (1 + Math.floor(i / 4)),
    tile(i % 2, Math.floor(i / 2) % 2, 2, 2, 3) +
      ",scale=752:500:flags=lanczos,crop=752:470",
    "garden/" + theme,
  );
}
encode("hero", "scale=1536:-2:flags=lanczos", "garden/garden", 91);
const used = new Set();
for (const [index, { letters }] of recipe.sheets.entries()) {
  if (Array.from(letters).length !== 24) throw Error("图集数量需为 6 × 4");
  for (const [slot, letter] of Array.from(letters).entries()) {
    const id = byLetter.get(letter);
    if (!id || used.has(id)) throw Error("缺失或重复的素材标识 " + letter);
    used.add(id);
    const replacement = Object.hasOwn(recipe.replacements, id);
    const crop = replacement
      ? ""
      : tile(slot % 6, Math.floor(slot / 6), 6, 4) + ",";
    const filter = crop + "scale=242:242:flags=lanczos,pad=256:256:7:7:white";
    encode(
      replacement ? id : "sheet" + (index + 1),
      filter,
      "pictures/" + id,
      88,
    );
  }
}
console.log(
  "图集校验完成，共 " +
    used.size +
    " 张识字素材和 " +
    covers.length +
    " 张封面。",
);
