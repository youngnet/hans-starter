import { resolve } from "node:path";
import { cp, readFile, writeFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import type { CharacterData } from "./src/types";

// 首页使用的图标单独缓存，避免导航栏同时拉取所有活动页图标。
const homeIcons = new Set([
  "ArrowRight",
  "BookOpen",
  "House",
  "Leaf",
  "MapTrifold",
  "Plant",
  "SpeakerHigh",
  "SpeakerSlash",
  "Sun",
  "Users",
  "ShieldCheck",
  "X",
  "Check",
  "LockSimple",
  "Flower",
  "CoatHanger",
  "EnvelopeOpen",
  "MoonStars",
]);

export default defineConfig({
  plugins: [
    react(),
    {
      name: "godot-web",
      // 直接使用随仓库提供的单线程模板。只在启动开发服务或构建时解压。
      async config(_, { mode, isPreview }) {
        if (mode === "test" || isPreview) return;
        const files = unzipSync(
          await readFile("godot/web_nothreads_release.zip"),
        );
        for (const name of [
          "godot.js",
          "godot.wasm",
          "godot.audio.worklet.js",
          "godot.audio.position.worklet.js",
        ])
          await writeFile(resolve("public/adventure", name), files[name]);
      },
    },
    {
      name: "character-catalog",
      // 与完整字库共用源文件，开发、测试和构建均由 Vite 生成索引。
      async load(id) {
        if (!id.endsWith("/characters.json?catalog")) return;
        const source = id.split("?")[0];
        this.addWatchFile(source);
        const rows: CharacterData[] = JSON.parse(
          await readFile(source, "utf8"),
        );
        // 续玩时在首页校验题目，不向浏览器发送整份字库或笔画路径。
        const catalog = await Promise.all(
          rows.map(async (c) => {
            const path = resolve("public/strokes", c.id + ".json");
            this.addWatchFile(path);
            const strokes = JSON.parse(await readFile(path, "utf8")).medians.length;
            return [
              c.id,
              c.char,
              c.level,
              c.theme,
              strokes,
              c.radicals ? [c.radicals.parts, c.radicals.distractor] : null,
            ];
          }),
        );
        return JSON.stringify(catalog);
      },
    },
    {
      name: "runtime-assets",
      apply: "build",
      async writeBundle({ dir }) {
        if (!dir) return;
        const excluded = new Set([
          resolve("public/audio/manifest.json"),
          resolve("public/audio/word-slices-manifest.json"),
        ]);
        await cp(resolve("public"), dir, {
          recursive: true,
          filter: (path) => !excluded.has(path),
        });
      },
    },
  ],
  build: {
    copyPublicDir: false,
    rollupOptions: {
      output: {
        // Vite 的预加载辅助函数也被 motion 动态引用，留给 Rollup 共享。
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (!id.includes("/node_modules/")) return;
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id))
            return "vendor-react";
          if (/\/(motion|framer-motion|motion-dom|motion-utils)\//.test(id))
            return "vendor-motion";
          if (id.includes("/@phosphor-icons/")) {
            const name = id.match(/\/(?:csr|defs)\/(\w+)\.es\.js$/)?.[1];
            return !name || homeIcons.has(name)
              ? "vendor-icons"
              : "vendor-activity-icons";
          }
        },
      },
    },
  },
  test: { environment: "jsdom", restoreMocks: true },
});
