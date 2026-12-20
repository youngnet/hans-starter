import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import characters from "../../data/characters.json";
import type { CharacterData } from "../../types";
import MorphIntro, { interpolatePath } from "./index";
import { MORPH_STORIES } from "./morphData";

const item = characters.find(
  (character) => character.id === "ri",
) as CharacterData;

const strokeAsset = {
  id: "ri",
  strokes: ["M 100 800 L 500 800 L 900 800", "M 500 800 L 500 100"],
  medians: [
    [
      [100, 800],
      [500, 800],
      [900, 800],
    ],
    [
      [500, 800],
      [500, 100],
    ],
  ],
};

describe("MorphIntro", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(strokeAsset),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("has one story and hand-drawn contour for every L1 character", () => {
    const levelOne = characters.filter((character) => character.level === 1);
    expect(levelOne).toHaveLength(40);
    expect(Object.keys(MORPH_STORIES)).toHaveLength(40);
    for (const character of levelOne) {
      const story = MORPH_STORIES[character.id];
      expect(story?.story).toMatch(/^“.+”/);
      expect(story?.story?.endsWith("。")).toBe(true);
      expect(story?.silhouette).toMatch(/^M/);
      expect(story?.sourceLabel).toMatch(/象形|轮廓联想/);
    }
    expect(MORPH_STORIES["yi"]?.source).toBe("association");
    expect(MORPH_STORIES["shang"]?.source).toBe("association");
    expect(MORPH_STORIES["xia"]?.source).toBe("association");
  });

  it("morphs path coordinates continuously rather than cross-fading", () => {
    const start = interpolatePath(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [0, 100],
        [100, 100],
      ],
      0,
    );
    const middle = interpolatePath(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [0, 100],
        [100, 100],
      ],
      0.5,
    );
    const end = interpolatePath(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [0, 100],
        [100, 100],
      ],
      1,
    );
    expect(start).toBe("M 0 0 L 100 0");
    expect(middle).toBe("M 0 50 L 100 50");
    expect(end).toBe("M 0 100 L 100 100");
  });

  it("announces the story on first slider movement and supports replay", async () => {
    const onStory = vi.fn();
    render(<MorphIntro item={item} paused={false} onStory={onStory} />);
    const slider = screen.getByRole("slider", {
      name: "拖动小太阳查看汉字演变",
    });
    fireEvent.change(slider, { target: { value: "48" } });
    expect(onStory).toHaveBeenCalledTimes(1);
    fireEvent.change(slider, { target: { value: "72" } });
    expect(onStory).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "再听小兔讲日的故事" }));
    expect(onStory).toHaveBeenCalledTimes(2);
    expect(
      screen.getByRole("img", { name: "日从实物图变成象形轮廓" }),
    ).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/strokes/ri.json");
  });

  it("keeps keyboard input available and falls back when stroke resources fail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const onStory = vi.fn();
    const onChangeStep = vi.fn();
    render(
      <MorphIntro
        item={item}
        paused={false}
        onStory={onStory}
        onChangeStep={onChangeStep}
      />,
    );
    const slider = screen.getByRole("slider");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    fireEvent.change(slider, { target: { value: "90" } });
    expect(onStory).toHaveBeenCalledTimes(1);
    expect(onChangeStep).toHaveBeenCalled();
    expect(
      await screen.findByText("字形资料暂时没加载，先看标准字也可以。"),
    ).toBeTruthy();
    expect(screen.getAllByText("规范楷书").length).toBeGreaterThan(0);
    expect(screen.getAllByText("日").length).toBeGreaterThan(0);
  });

  it("disables every control while paused", () => {
    const onStory = vi.fn();
    render(<MorphIntro item={item} paused onStory={onStory} />);
    expect(screen.getByRole("slider").hasAttribute("disabled")).toBe(true);
    expect(
      screen
        .getByRole("button", { name: "点击魔法棒推进汉字演变" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen
        .getByRole("button", { name: "再听小兔讲日的故事" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
});
