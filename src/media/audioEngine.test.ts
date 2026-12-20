import { afterEach, expect, it, vi } from "vitest";
import {
  characterAt,
  speakWord,
  stopAudio,
  speakCharacter,
} from "./audioEngine";

const cues = [
  { text: "日出", startMs: 100, endMs: 500 },
  { text: "日出", startMs: 700, endMs: 1200 },
];
it.each([
  [0, -1],
  [100, 0],
  [305, 1],
  [500, -1],
  [680, -1],
  [700, 3],
  [1000, 4],
  [1200, -1],
])("对齐重复词、标点与词间停顿 %i ms", (ms, index) => {
  expect(characterAt("日出，日出。", cues, ms, 1500)).toBe(index);
});
it("无时间戳的旧音频只在时长已知且播放期间估算位置", () => {
  expect(characterAt("小草", [], 300, NaN)).toBe(-1);
  expect(characterAt("小草", [], 800, 1000)).toBe(1);
  expect(characterAt("小草", [], 1500, 1000)).toBe(-1);
});
afterEach(() => {
  stopAudio();
  vi.unstubAllGlobals();
});
it("只播放点中的词，换到单字时旧声音停止", async () => {
  const files: string[] = [];
  const stopped: string[] = [];
  vi.stubGlobal(
    "Audio",
    class {
      constructor(readonly src: string) {
        files.push(src.split("?")[0]);
      }
      play() {
        return Promise.resolve();
      }
      pause() {
        stopped.push(this.src.split("?")[0]);
      }
    },
  );
  await speakWord("ri", 1);
  await speakCharacter("shan");
  expect(files).toEqual(["/audio/words/ri-1.m4a", "/audio/shan.m4a"]);
  expect(stopped).toEqual(["/audio/words/ri-1.m4a"]);
});

it("翻页、点单字与播放错误都不能触发读完，正常结束只记一次", async () => {
  const { speakBookPage, speakBookLetter } = await import("./audioEngine");
  class Player {
    currentTime = 0;
    ended = false;
    error = false;
    onended?: () => void;
    onerror?: () => void;
    constructor() {
      players.push(this);
    }
    play() {
      return Promise.resolve();
    }
    pause() {}
  }
  const players: Player[] = [];
  vi.stubGlobal("Audio", Player);
  const end = vi.fn();
  const play = () => speakBookPage("sun", 3, "月下水，水中月！", vi.fn(), end);
  await play();
  expect(await speakBookLetter("。")).toBe(false);
  await speakBookLetter("日");
  players[0].ended = true;
  players[0].onended?.();
  await play();
  players[2].error = true;
  players[2].onerror?.();
  expect(end).not.toHaveBeenCalled();
  await play();
  players[3].ended = true;
  players[3].onended?.();
  players[3].onended?.();
  expect(end).toHaveBeenCalledTimes(1);
});

it("按绘本和主题请求一份带批次的时间轴，复用同组请求，失败可重试", async () => {
  const { loadTimings } = await import("./timings");
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ "books/test-0": cues, "books/test-1": cues }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ "sentences/ri": cues }),
    });
  vi.stubGlobal("fetch", request);
  expect(await loadTimings("books", "test", "books/test-0")).toEqual([]);
  expect(
    await Promise.all([
      loadTimings("books", "test", "books/test-0"),
      loadTimings("books", "test", "books/test-1"),
    ]),
  ).toEqual([cues, cues]);
  expect(await loadTimings("sentences", "park", "sentences/ri")).toEqual(cues);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[1][0]).toMatch(
    /^\/audio\/timings\/books\/test\.json\?v=[a-f0-9]{16}$/,
  );
  expect(request.mock.calls[2][0]).toContain("/timings/sentences/park.json?v=");
});

it("儿歌按主题和句号取音，切换时旧回调失效，播放故障单独通知", async () => {
  const { speakRhyme } = await import("./audioEngine");
  class Player {
    currentTime = 0;
    ended = false;
    error = false;
    onended?: () => void;
    onerror?: () => void;
    constructor(readonly src: string) {
      players.push(this);
    }
    play() {
      return Promise.resolve();
    }
    pause() {}
  }
  const players: Player[] = [];
  vi.stubGlobal("Audio", Player);
  const next = vi.fn(),
    failed = vi.fn();
  await speakRhyme("animals", 0, next, failed);
  await speakRhyme("animals", 1, next, failed);
  expect(players[1].src).toMatch(/^\/audio\/rhymes\/animals-1\.m4a\?v=/);
  players[0].ended = true;
  players[0].onended?.();
  expect(next).not.toHaveBeenCalled();
  players[1].ended = true;
  players[1].onended?.();
  expect(next).toHaveBeenCalledOnce();
  await speakRhyme("animals", 2, next, failed);
  players[2].error = true;
  players[2].onerror?.();
  expect(failed).toHaveBeenCalledOnce();
  expect(next).toHaveBeenCalledOnce();
});
