// 从透明原稿按行列切出场景物件。跟读与探险使用相同的本地资源。
import { readFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
const source = resolve(root, "assets/source/scenes");
const output = resolve(root, "public/assets/game/pieces");
const sheets = JSON.parse(
  readFileSync(resolve(source, "prompts.json"), "utf8"),
);
mkdirSync(output, { recursive: true });
for (const { id, tiles } of sheets) {
  const cols = Math.sqrt(tiles.length);
  if (!Number.isInteger(cols)) throw new Error(id + " 的原画需要正方形网格");
  for (const [index, name] of tiles.entries()) {
    const x = index % cols,
      y = Math.floor(index / cols);
    const size = id === "voice" || name === "yu" ? 224 : 160;
    // 最后一行花瓣高出均分线少许，按实际分界预留。
    const offset = id === "voice" && x === 2 && y > 0 ? -14 : 0;
    const crop =
      "crop=iw/" +
      cols +
      "-4:ih/" +
      cols +
      "-4:iw*" +
      x +
      "/" +
      cols +
      "+2:ih*" +
      y +
      "/" +
      cols +
      "+" +
      (2 + offset);
    execFileSync(process.env.HANS_FFMPEG || "ffmpeg", [
      "-loglevel",
      "error",
      "-nostdin",
      "-y",
      "-i",
      resolve(source, id + ".png"),
      "-vf",
      crop + ",scale=" + size + ":" + size + ":flags=lanczos,format=yuva420p",
      "-frames:v",
      "1",
      "-c:v",
      "libwebp",
      "-quality",
      "72",
      "-compression_level",
      "6",
      resolve(output, name + ".webp"),
    ]);
  }
}
