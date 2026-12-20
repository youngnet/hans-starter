#!/usr/bin/env node

import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const charactersPath = path.join(projectRoot, "src/data/characters.json");
const outputDir = path.join(projectRoot, "public/strokes");
const packageRoot = path.dirname(require.resolve("hanzi-writer-data/日"));
const packageVersion = JSON.parse(
  await readFile(path.join(packageRoot, "package.json"), "utf8"),
).version;

const characters = JSON.parse(await readFile(charactersPath, "utf8"));
if (!Array.isArray(characters) || characters.length !== 300) {
  throw new Error(
    `Expected exactly 300 characters, found ${characters?.length ?? "unknown"}`,
  );
}

await mkdir(outputDir, { recursive: true });
const writtenIds = new Set();
for (const character of characters) {
  if (!character?.id || !character?.char || writtenIds.has(character.id)) {
    throw new Error(
      `Invalid or duplicate character id: ${JSON.stringify(character)}`,
    );
  }
  writtenIds.add(character.id);
  const sourcePath = path.join(packageRoot, `${character.char}.json`);
  let source;
  try {
    source = JSON.parse(await readFile(sourcePath, "utf8"));
  } catch (error) {
    throw new Error(
      `Missing hanzi-writer-data for ${character.id} (${character.char}): ${error.message}`,
    );
  }
  if (
    !Array.isArray(source.strokes) ||
    !Array.isArray(source.medians) ||
    source.strokes.length !== source.medians.length ||
    source.strokes.length === 0
  ) {
    throw new Error(
      `Malformed stroke data for ${character.id} (${character.char})`,
    );
  }
  const payload = {
    id: character.id,
    char: character.char,
    strokes: source.strokes,
    medians: source.medians,
    source: `hanzi-writer-data ${packageVersion} (Make Me a Hanzi data)`,
    license: "ARPHIC PUBLIC LICENSE (ARPHICPL.TXT)",
  };
  await writeFile(
    path.join(outputDir, `${character.id}.json`),
    `${JSON.stringify(payload)}\n`,
    "utf8",
  );
}

await writeFile(
  path.join(outputDir, "NOTICE.md"),
  `# 笔画数据归属\n\n` +
    `本目录的 ${writtenIds.size} 份 JSON 笔画数据由 [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) ${packageVersion} 提取。该项目数据源自 [Make Me a Hanzi](https://github.com/skishore/makemeahanzi)。\n\n` +
    `原始数据中的字形路径与中轴线受 **ARPHIC PUBLIC LICENSE** 约束，版权归 Arphic Technology Co., Ltd. 所有。完整许可证文本随 npm 包提供于 \`ARPHICPL.TXT\`，并已随本仓库的生成说明保留。如需重新提取，请在项目根目录运行以下命令。\n\n` +
    `\`\`\`sh\nnode scripts/extract-strokes.mjs\n\`\`\`\n`,
  "utf8",
);
await writeFile(
  path.join(outputDir, "ARPHICPL.TXT"),
  await readFile(path.join(packageRoot, "ARPHICPL.TXT"), "utf8"),
  "utf8",
);

console.log(
  `Extracted ${writtenIds.size} stroke files to ${path.relative(projectRoot, outputDir)}`,
);
