// 从每张 2×2 的水彩原画按阅读顺序裁切，避开接缝并统一为 16:10。
import { readFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
const source = resolve(root, "assets/source/books");
const output = resolve(root, "public/assets");
const sheets = JSON.parse(
  readFileSync(resolve(source, "prompts.json"), "utf8"),
);
const backgrounds = ["farm", "kitchen", "living", "seasons"];
const selected = process.argv.slice(2);
const books = JSON.parse(
  readFileSync(resolve(root, "src/data/books.json"), "utf8"),
);
for (const dir of ["books", "game"])
  mkdirSync(resolve(output, dir), { recursive: true });
for (const id of Object.keys(sheets)) {
  if (selected.length && !selected.includes(id)) continue;
  const compact = books.some((book) => book.id === id && book.level >= 3);
  const size = compact ? "640:400" : "752:470";
  for (let n = 0; n < 4; n++) {
    const file =
      id === "scenes" ? "game/" + backgrounds[n] : "books/" + id + "-" + n;
    const x = n % 2 ? "iw/2+4" : "4";
    const y = n >= 2 ? "ih/2+4" : "4";
    execFileSync(process.env.HANS_FFMPEG || "ffmpeg", [
      "-loglevel",
      "error",
      "-nostdin",
      "-y",
      "-i",
      resolve(source, id + ".png"),
      "-vf",
      "crop=iw/2-8:ih/2-8:" +
        x +
        ":" +
        y +
        `,scale=${size}:force_original_aspect_ratio=increase:flags=lanczos,crop=${size},setsar=1`,
      "-frames:v",
      "1",
      "-c:v",
      "libwebp",
      "-quality",
      compact ? "58" : id === "scenes" ? "80" : "73",
      "-compression_level",
      "6",
      resolve(output, file + ".webp"),
    ]);
  }
}
