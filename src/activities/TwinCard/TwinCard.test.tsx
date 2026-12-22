import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CharacterData, AppSettings } from "../../types";

const { speakCharacter, stopAudio } = vi.hoisted(() => ({
  speakCharacter: vi.fn().mockResolvedValue(true),
  stopAudio: vi.fn(),
}));

vi.mock("../../media/audioEngine", () => ({ speakCharacter, stopAudio }));

import TwinCard from "./index";

import { createSnapshot } from "../../domain/storage";
const settings: AppSettings = {
  ...createSnapshot().settings,
  sound: true,
  pinyin: true,
  sessionMinutes: 5,
  enableStroke: true,
  enableSfx: true,
  enableSpeakAlong: true,
  dailyNewLimit: 2,
  quizChoices: "auto",
};

const makeCharacter = (id: string, char: string): CharacterData => ({
  id,
  char,
  pinyin: id === "ri" ? "rì" : "mù",
  word: id === "ri" ? "日出" : "目光",
  meaning: "",
  parentTip: "",
  words: [],
  sentence: "",
  question: "",
  shapeHint: "",
  emoji: "",
  level: 1,
  category: "pictograph",
  confusables: [],
  theme: "park",
});

const left = makeCharacter("ri", "日");
const right = makeCharacter("mu-eye", "目");

async function flushAssetLoading() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

const strokeAsset = {
  strokes: [
    "M 10 10 L 100 10",
    "M 20 20 L 100 20",
    "M 30 30 L 100 30",
    "M 40 40 L 100 40",
  ],
  medians: [
    [
      [10, 10],
      [100, 10],
    ],
    [
      [20, 20],
      [100, 20],
    ],
    [
      [30, 30],
      [100, 30],
    ],
    [
      [40, 40],
      [100, 40],
    ],
  ],
};

describe("TwinCard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve(
              url.endsWith("mu-eye.json")
                ? {
                    ...strokeAsset,
                    strokes: [...strokeAsset.strokes, "M 50 50 L 100 50"],
                    medians: [
                      ...strokeAsset.medians,
                      [
                        [50, 50],
                        [100, 50],
                      ],
                    ],
                  }
                : strokeAsset,
            ),
        }),
      ),
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    speakCharacter.mockClear();
    stopAudio.mockClear();
  });

  it("loads both stroke assets and highlights the extra stroke", async () => {
    render(
      <TwinCard
        left={left}
        right={right}
        settings={settings}
        paused={false}
        onContinue={vi.fn()}
      />,
    );

    await flushAssetLoading();
    expect(
      screen
        .getByTestId("twin-stroke-right-4")
        .classList.contains("is-difference"),
    ).toBe(true);
    expect(fetch).toHaveBeenCalledWith("/strokes/ri.json");
    expect(fetch).toHaveBeenCalledWith("/strokes/mu-eye.json");
    expect(screen.getByText("多出来的一横，找到了吗？")).toBeTruthy();
  });

  it("lets children tap either character to hear it", async () => {
    render(
      <TwinCard
        left={left}
        right={right}
        settings={settings}
        paused={false}
        onContinue={vi.fn()}
      />,
    );
    await flushAssetLoading();
    expect(screen.getByTestId("twin-stroke-right-4")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "听日" }));
    fireEvent.click(screen.getByRole("button", { name: "听目" }));
    expect(speakCharacter).toHaveBeenNthCalledWith(1, "ri");
    expect(speakCharacter).toHaveBeenNthCalledWith(2, "mu-eye");
  });

  it("remains on the comparison until the child continues, even after a pause", async () => {
    const onContinue = vi.fn();
    const { rerender } = render(
      <TwinCard
        left={left}
        right={right}
        settings={settings}
        paused={false}
        onContinue={onContinue}
      />,
    );
    await flushAssetLoading();
    expect(screen.getByTestId("twin-stroke-right-4")).toBeTruthy();

    act(() => vi.advanceTimersByTime(5000));
    rerender(
      <TwinCard
        left={left}
        right={right}
        settings={settings}
        paused
        onContinue={onContinue}
      />,
    );
    expect(stopAudio).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(8000));
    expect(onContinue).not.toHaveBeenCalled();

    rerender(
      <TwinCard
        left={left}
        right={right}
        settings={settings}
        paused={false}
        onContinue={onContinue}
      />,
    );
    act(() => vi.advanceTimersByTime(4999));
    expect(onContinue).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(60000));
    expect(onContinue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "继续" }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("falls back to plain characters when strokes fail and respects mute", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(
      <TwinCard
        left={left}
        right={right}
        settings={{ ...settings, sound: false }}
        paused={false}
        onContinue={vi.fn()}
      />,
    );

    await flushAssetLoading();
    expect(screen.getByText("笔画资料暂时没加载，也能找找字形。")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "听日" }));
    expect(speakCharacter).not.toHaveBeenCalled();
    expect(screen.getAllByText("日").length).toBeGreaterThan(0);
    expect(screen.getAllByText("目").length).toBeGreaterThan(0);
  });
});
