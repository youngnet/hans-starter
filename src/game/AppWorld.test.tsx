import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../App";
import { createSnapshot } from "../domain/storage";
import { record } from "../domain/scheduler";
import { APP_STORAGE_KEY } from "../domain/store";
import { createParkSession } from "./session";
import { feedback } from "../media/audioEngine";

vi.mock("../media/audioEngine", () => ({
  observePlayback: () => () => {},
  speechBusy: () => false,
  currentPlayback: () => 0,
  audioTimeoutMs: 8000,
  playSequence: vi.fn(async () => true),
  speakCharacter: vi.fn(async () => true),
  speakGuide: vi.fn(async () => true),
  speakStory: vi.fn(async () => true),
  speakExploration: vi.fn(async () => true),
  stopAudio: vi.fn(),
  feedback: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(feedback).mockClear();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("首页进入公园，纯物件操作不计认字答对，刷新后保留显字检查点且不重复接触", async () => {
  const original = createSnapshot();
  original.settings.setupDone = true;
  original.learning.sessions = 4;
  original.settings.sound = false;
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(original));
  const view = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "去公园种花" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "一起出发" }, { timeout: 3000 }),
  );
  fireEvent.click(screen.getByRole("button", { name: "水壶物件" }));
  fireEvent.click(screen.getByRole("button", { name: "小河目标" }));
  await screen.findByRole(
    "button",
    { name: "认一认这个字" },
    { timeout: 2000 },
  );
  await waitFor(() =>
    expect(
      JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!).scenes.park.phase,
    ).toBe("card"),
  );
  let stored = JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!);
  expect(stored.learning.progress.shui).toMatchObject({
    independentCount: 0,
    assistedCount: 0,
  });
  expect(stored.learning.progress.shui.completedAt).toBeUndefined();
  expect(stored.learning.sessions).toBe(4);
  view.unmount();
  render(<App />);
  fireEvent.click(
    await screen.findByRole(
      "button",
      { name: "继续公园探险" },
      { timeout: 3000 },
    ),
  );
  expect(screen.getByRole("button", { name: "认一认这个字" })).toBeTruthy();
  stored = JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!);
  expect(stored.learning.progress.shui.history).toHaveLength(1);
});

it("第三题完成和奖励领取只增加一轮，退出回小游戏，其他字的进度保留", async () => {
  const snap = createSnapshot();
  snap.settings.setupDone = true;
  const learning = record(snap.learning, "ri", "independent", 1);
  learning.sessions = 2;

  const park = {
    ...createParkSession(),
    taskIndex: 2,
    phase: "quiz" as const,
    answered: true,
  };
  localStorage.setItem(
    APP_STORAGE_KEY,
    JSON.stringify({ ...snap, learning, scenes: { park } }),
  );
  window.history.replaceState(null, "", "/#games");
  const view = render(<App />);
  fireEvent.click(
    await screen.findByRole(
      "button",
      { name: "继续公园探险" },
      { timeout: 3000 },
    ),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "继续探险" }, { timeout: 3000 }),
  );
  expect(feedback).not.toHaveBeenCalledWith("stamp", true);
  expect(feedback).toHaveBeenCalledWith("done", true);
  expect(screen.queryByText(/接了水，浇了花/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "把小花种进花园" }));
  expect(feedback).toHaveBeenCalledWith("stamp", true);
  expect(feedback).toHaveBeenCalledTimes(2);
  await waitFor(() =>
    expect(
      JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!).learning.sessions,
    ).toBe(3),
  );
  fireEvent.click(screen.getByRole("button", { name: "玩好了" }));
  expect(window.location.hash).toBe("#games");
  view.unmount();
  render(<App />);
  fireEvent.click(
    await screen.findByRole(
      "button",
      { name: "看看公园的小花" },
      { timeout: 3000 },
    ),
  );
  const stored = JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!);
  expect(stored.learning.sessions).toBe(3);
  expect(stored.learning.progress.ri.independentCount).toBe(1);
  expect(stored.scenes.park.flowerUnlocked).toBe(true);
  expect(feedback).toHaveBeenCalledTimes(2);
});
