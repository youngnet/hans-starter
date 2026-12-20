import { afterEach, expect, it, vi } from "vitest";
import {
  speakCharacter,
  speakGuide,
  speakStory,
  stopAudio,
} from "./audioEngine";

afterEach(() => {
  stopAudio();
  vi.unstubAllGlobals();
});

it("单字、讲解和引导均使用音频批次版本，避免浏览器继续播放旧声音", async () => {
  const sources: string[] = [];
  vi.stubGlobal(
    "Audio",
    class {
      currentTime = 0;
      constructor(source: string) {
        sources.push(source);
      }
      play() {
        return Promise.resolve();
      }
      pause() {}
    },
  );
  await speakCharacter("ri");
  await speakStory("ri");
  await speakGuide("learn");
  const urls = sources.map((source) => new URL(source, "http://localhost"));
  expect(urls.map((url) => url.pathname)).toEqual([
    "/audio/ri.m4a",
    "/audio/stories/ri.m4a",
    "/audio/guides/learn.m4a",
  ]);
  for (const url of urls)
    expect(url.searchParams.get("v")).toMatch(/^[a-f0-9]{16}$/);
});

it("主动停止尚未启动的声音时，不把浏览器的取消结果当作播放故障", async () => {
  let rejectPlayback: (error: Error) => void = () => {};
  const pending = new Promise<void>((_, reject) => {
    rejectPlayback = reject;
  });
  vi.stubGlobal(
    "Audio",
    class {
      currentTime = 0;
      play() {
        return pending;
      }
      pause() {
        rejectPlayback(new Error("interrupted"));
      }
    },
  );
  const playback = speakStory("ri");
  stopAudio();
  expect(await playback).toBe(true);
});

it("仍在播放的请求失败时，向界面报告故障以提供陪读提示", async () => {
  vi.stubGlobal(
    "Audio",
    class {
      currentTime = 0;
      play() {
        return Promise.reject(new Error("missing file"));
      }
      pause() {}
    },
  );
  expect(await speakCharacter("ri")).toBe(false);
});
