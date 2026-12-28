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

it("引导结束后留出间隔才播目标，只有目标启动才算听到，间隔也可取消", async () => {
  vi.useFakeTimers();
  const tracks: { src: string; onended?: () => void }[] = [];
  vi.stubGlobal(
    "Audio",
    class {
      ended = true;
      constructor(public src: string) {
        tracks.push(this);
      }
      play = async () => {};
      pause() {}
    },
  );
  try {
    const { playSequence, currentPlayback } = await import("./audioEngine");
    let heard = false;
    const playback = playSequence(["guides/listen", "ri"]).then((ok) => {
      heard = ok;
    });
    const id = currentPlayback();
    await vi.advanceTimersByTimeAsync(500);
    expect(heard).toBe(false);
    tracks[0].onended!();
    await vi.advanceTimersByTimeAsync(259);
    expect(tracks).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await playback;
    expect(tracks[1].src).toContain("/audio/ri.m4a");
    expect(currentPlayback()).toBe(id);
    expect(heard).toBe(true);
    const other = playSequence(["ri", "stories/ri"]);
    tracks[2].onended!();
    stopAudio();
    await vi.advanceTimersByTimeAsync(500);
    expect(await other).toBe(false);
    expect(tracks).toHaveLength(3);
  } finally {
    vi.useRealTimers();
  }
});

it.each(["startup", "stalled", "long"])(
  "离线音频看播放进度处理超时，不会把长故事截断或把卡顿当作读完 %s",
  async (mode) => {
    vi.useFakeTimers();
    const onEnded = vi.fn();
    const onError = vi.fn();
    const pause = vi.fn();
    let audio!: Player;
    class Player {
      currentTime = 0;
      ended = false;
      ontimeupdate?: () => void;
      onended?: () => void;
      constructor() {
        audio = this;
      }
      play = () =>
        mode === "startup" ? new Promise<void>(() => {}) : Promise.resolve();
      pause = pause;
    }
    vi.stubGlobal("Audio", Player);
    try {
      const { speechBusy } = await import("./audioEngine");
      const playback = speakStory("ri", { onEnded, onError });
      await vi.advanceTimersByTimeAsync(7999);
      expect(speechBusy()).toBe(true);
      if (mode === "long") {
        audio.currentTime = 7;
        audio.ontimeupdate?.();
        await vi.advanceTimersByTimeAsync(6000);
        expect(speechBusy()).toBe(true);
        audio.ended = true;
        audio.onended?.();
        expect(onEnded).toHaveBeenCalledOnce();
        expect(onError).not.toHaveBeenCalled();
        expect(pause).not.toHaveBeenCalled();
      } else {
        await vi.advanceTimersByTimeAsync(1);
        expect(onError).toHaveBeenCalledOnce();
        expect(pause).toHaveBeenCalledOnce();
        audio.ended = true;
        audio.onended?.();
        expect(onEnded).not.toHaveBeenCalled();
      }
      expect(await playback).toBe(mode !== "startup");
      expect(speechBusy()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  },
);
