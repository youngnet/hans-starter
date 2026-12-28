import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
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
    vi.useRealTimers();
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
    expect(fetch).toHaveBeenCalledWith(
      "/strokes/ri.json",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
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

  it("偏离后可以回到笔画，实时笔迹和百分之八十的进度能吸附完成", async () => {
    mockStrokeData();
    const stroke = vi.fn();
    render(
      <StrokeSandbox
        character={character}
        paused={false}
        onStroke={stroke}
        onComplete={vi.fn()}
      />,
    );
    const board = await screen.findByRole("img");
    dispatchPointer(board, "pointerdown", [100, 100]);
    dispatchPointer(board, "pointermove", [500, 100]);
    expect(board.querySelector(".live-ink")).toBeTruthy();
    dispatchPointer(board, "pointermove", [520, 530]);
    expect(
      board.querySelector(".stroke-fill")?.getAttribute("stroke-dasharray"),
    ).toBe("0.5 1");
    dispatchPointer(board, "pointermove", [740, 100]);
    dispatchPointer(board, "pointerup", [740, 100]);
    expect(stroke).toHaveBeenCalledOnce();
  });
  it("同一笔两次中断后示范，切换点亮保留已写的笔且不记完整描红", async () => {
    const done = vi.fn(),
      miss = vi.fn();
    render(
      <StrokeSandbox
        character={character}
        paused={false}
        onStroke={vi.fn()}
        onComplete={done}
        onMiss={miss}
      />,
    );
    await screen.findByRole("img", { name: "日描红画板" });
    drawStroke([
      [100, 100],
      [500, 100],
      [900, 100],
    ]);
    drawStroke([[900, 100]]);
    drawStroke([[900, 100]]);
    expect(miss).toHaveBeenCalledOnce();
    expect(document.querySelector(".stroke-example")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "改用点亮" }));
    expect(
      document.querySelectorAll(".stroke-sandbox-guide.is-complete"),
    ).toHaveLength(1);
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "点亮第2笔" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(done).toHaveBeenCalledWith(false);
  });

  it("长字示范须主动开启，续写余笔不发描红记录", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        strokes: Array(10).fill(data.strokes[0]),
        medians: Array(10).fill(data.medians[0]),
      }),
    } as Response);
    vi.useFakeTimers();
    const done = vi.fn();
    const stroke = vi.fn();
    render(
      <StrokeSandbox
        character={character}
        paused={false}
        startAt={8}
        onStroke={stroke}
        onComplete={done}
      />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    for (const ms of [5000, 5000, 8000])
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    expect(stroke).not.toHaveBeenCalled();
    expect(
      document.querySelectorAll(".stroke-sandbox-guide.is-complete"),
    ).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "小兔写完" }));
    for (const ms of [100, 620, 100, 620])
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    expect(stroke).toHaveBeenCalledTimes(2);
    expect(done).toHaveBeenCalledWith(false);
  });

  it("点亮模式只接受当前起点，飞行中连点不会越过笔顺", async () => {
    mockStrokeData();
    const stroke = vi.fn(),
      done = vi.fn();
    render(
      <StrokeSandbox
        character={character}
        paused={false}
        light
        onStroke={stroke}
        onComplete={done}
      />,
    );
    const board = await screen.findByRole("button", { name: "点亮第1笔" });
    dispatchPointer(board, "pointerdown", [900, 900]);
    expect(stroke).not.toHaveBeenCalled();
    dispatchPointer(board, "pointerdown", [100, 100]);
    dispatchPointer(board, "pointerdown", [100, 100]);
    await screen.findByRole("button", { name: "点亮第2笔" });
    expect(stroke).toHaveBeenCalledOnce();
    expect(done).not.toHaveBeenCalled();
  });
});
