import { spawnSync } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const project = resolve("godot/adventure");
await mkdir(resolve(project, ".godot"), { recursive: true });

function godot(...args) {
  const child = spawnSync(
    process.env.GODOT_BIN || "godot",
    [
      "--headless",
      "--path",
      project,
      "--log-file",
      resolve(project, ".godot/export.log"),
      ...args,
    ],
    { encoding: "utf8", timeout: 120000, windowsHide: true },
  );
  if (child.error) throw child.error;
  process.stdout.write(child.stdout);
  process.stderr.write(child.stderr);
  // Godot 的部分场景运行时错误会得到 0 退出码。
  if (/SCRIPT ERROR:|^ERROR:/m.test(child.stderr + child.stdout)) {
    throw new Error("Godot 报错，保留原有资源包");
  }
  if (child.status !== 0) process.exit(child.status ?? 1);
  return child.stdout;
}

godot("--import");
godot("--check-only", "--script", "res://island.gd");
// 引擎由 Vite 从本地模板解压。这里只更新独立的场景资源包。
const pack = resolve(project, ".godot/game.pck");
godot("--export-pack", "Web", pack);
const report = godot(
  "--main-pack",
  pack,
  "--script",
  resolve("scripts/check-island.gd"),
  "--quit-after",
  "50",
);
if (!report.includes("Errors: 0")) throw new Error("未完成星灯岛场景检查");
await copyFile(pack, resolve("public/adventure/game.pck"));
