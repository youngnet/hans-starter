import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StrokeSandbox from "./StrokeSandbox";
import type { CharacterData } from "../../types";

const character: CharacterData = {
  id: "ri",
  char: "日",
  pinyin: "rì",
  word: "日出",
  meaning: "太阳",
  parentTip: "找一找太阳。",
  words: ["日出"],
  sentence: "太阳出来了。",
  question: "太阳在哪里？",
  shapeHint: "外面是方框。",
  emoji: "☀️",
  theme: "park",
  level: 1,
  category: "pictograph",
  confusables: [],
};

const data = {
  id: "ri",
  char: "日",
  strokes: ["M 100 800 L 900 800", "M 900 800 L 900 0"],
  medians: [
    [
      [100, 800],
      [500, 800],
      [900, 800],
    ],
    [
      [900, 800],
      [900, 400],
      [900, 0],
    ],
  ],
};

function mockStrokeData() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(data) }),
  );
  vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 1024,
    bottom: 1024,
    width: 1024,
    height: 1024,
    toJSON: () => ({}),
  });
}

function drawStroke(points: Array<[number, number]>) {
  const svg = screen.getByRole("img", { name: "日描红画板" });
  const [first, ...moves] = points;
  dispatchPointer(svg, "pointerdown", first);
  for (const point of moves) {
    dispatchPointer(svg, "pointermove", point);
  }
  dispatchPointer(svg, "pointerup", points.at(-1) ?? first);
}

function dispatchPointer(
  target: Element,
  type: string,
  [x, y]: [number, number],
) {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, "clientX", { value: x });
  Object.defineProperty(event, "clientY", { value: y });
  Object.defineProperty(event, "pointerId", { value: 1 });
  fireEvent(target, event);
}

describe("StrokeSandbox", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockStrokeData();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
    vi.restoreAllMocks();
  });

  it("loads the character's strokes and shows a concise tracing guide", async () => {
    render(
      <StrokeSandbox
        character={character}
        onComplete={vi.fn()}
        onStroke={vi.fn()}
        paused={false}
      />,
    );

    expect(await screen.findByRole("img", { name: "日描红画板" })).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/strokes/ri.json");
    expect(screen.getByText("从萤火虫出发，沿着中间线慢慢写。")).toBeTruthy();
    expect(screen.getByTestId("stroke-guide-0")).toBeTruthy();
    expect(screen.getByTestId("stroke-median-0")).toBeTruthy();
  });

  it("requires a directional trace and retries a failed stroke", async () => {
    const onStroke = vi.fn();
    render(
      <StrokeSandbox
        character={character}
        onComplete={vi.fn()}
        onStroke={onStroke}
        paused={false}
      />,
    );
    await screen.findByRole("img", { name: "日描红画板" });

    // A tap cannot complete a stroke.
    drawStroke([[100, 100]]);
    expect(onStroke).not.toHaveBeenCalled();
    expect(screen.getByText("再试一次，从萤火虫的位置出发。")).toBeTruthy();

    // Drawing backwards is rejected, while the correctly directed retry succeeds.
    drawStroke([
      [900, 100],
      [500, 100],
      [100, 100],
    ]);
    expect(onStroke).not.toHaveBeenCalled();
    drawStroke([
      [100, 100],
      [500, 100],
      [900, 100],
    ]);
    expect(screen.getByText(/再试一次|太棒了/)).toBeTruthy();
    expect(onStroke).toHaveBeenCalledTimes(1);
    expect(screen.getByText("太棒了，接着写下一笔。")).toBeTruthy();
  });

  it("does not accept input while paused and calls completion only once", async () => {
    const onComplete = vi.fn();
    const onStroke = vi.fn();
    const { rerender } = render(
      <StrokeSandbox
        character={character}
        onComplete={onComplete}
        onStroke={onStroke}
        paused
      />,
    );
    await screen.findByRole("img", { name: "日描红画板" });
    expect(screen.getAllByText("画板已暂停").length).toBeGreaterThan(0);
    drawStroke([
      [100, 100],
      [500, 100],
      [900, 100],
    ]);
    expect(onStroke).not.toHaveBeenCalled();

    rerender(
      <StrokeSandbox
        character={character}
        onComplete={onComplete}
        onStroke={onStroke}
        paused={false}
      />,
    );
    drawStroke([
      [100, 100],
      [500, 100],
      [900, 100],
    ]);
    drawStroke([
      [900, 100],
      [900, 500],
      [900, 900],
    ]);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(screen.getByText("完成啦！")).toBeTruthy();
    drawStroke([
      [900, 100],
      [900, 500],
      [900, 900],
    ]);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
