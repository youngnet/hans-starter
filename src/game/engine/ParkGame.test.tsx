import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { PARK_LAYOUT, ParkGame, toParkWorldPoint } from "./ParkGame";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal(
    "PointerEvent",
    class extends MouseEvent {
      pointerId: number;
      pointerType: string;
      isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? "mouse";
        this.isPrimary = init.isPrimary ?? true;
      }
    },
  );
});

function dragFixture(task: "water" | "flower" | "wood" = "water") {
  const onAction = vi.fn();
  const props = {
    task,
    completed: false,
    paused: false,
    reducedMotion: false,
    onAction,
  };
  const result = render(<ParkGame {...props} />);
  const source = screen.getByRole("button", {
    name: task === "wood" ? "木头物件" : "水壶物件",
  });
  const stage = source.closest<HTMLDivElement>(".park-stage")!;
  vi.spyOn(stage, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 960,
    height: 600,
  } as DOMRect);
  return { ...result, props, source, stage, onAction };
}

function finishAction() {
  act(() => {
    vi.advanceTimersByTime(700);
  });
}

describe("visible object dragging", () => {
  it.each(["mouse", "touch"])(
    "moves the visible object with a %s pointer before release",
    (pointerType) => {
      const { source, stage, onAction } = dragFixture();
      const initialPosition = source.style.left;
      fireEvent.pointerDown(source, {
        pointerId: 7,
        pointerType,
        clientX: 430,
        clientY: 450,
      });
      fireEvent.pointerMove(stage, {
        pointerId: 7,
        pointerType,
        clientX: 300,
        clientY: 420,
      });

      expect(source.querySelector("img.scene-piece")?.getAttribute("src")).toBe(
        "/assets/game/pieces/can.webp",
      );
      expect(source.style.left).not.toBe(initialPosition);
      expect(source.getAttribute("aria-pressed")).toBe("true");
      expect(onAction).not.toHaveBeenCalled();

      fireEvent.pointerMove(stage, {
        pointerId: 7,
        pointerType,
        clientX: 180,
        clientY: 384,
      });
      expect(screen.getByRole("status").textContent).toContain("松手");
      fireEvent.pointerUp(stage, {
        pointerId: 7,
        pointerType,
        clientX: 180,
        clientY: 384,
      });
      fireEvent.click(stage);
      finishAction();
      expect(onAction).toHaveBeenCalledExactlyOnceWith("fill-water");
    },
  );

  it.each(["pointerCancel", "lostPointerCapture"] as const)(
    "returns the object after %s without accepting a later target",
    (event) => {
      const { source, stage, onAction } = dragFixture();
      const initialPosition = source.style.left;
      fireEvent.pointerDown(source, {
        pointerId: 3,
        clientX: 430,
        clientY: 450,
      });
      fireEvent.pointerMove(stage, {
        pointerId: 3,
        clientX: 300,
        clientY: 420,
      });
      fireEvent[event](stage, { pointerId: 3 });
      expect(source.style.left).toBe(initialPosition);
      fireEvent.click(screen.getByRole("button", { name: "小河目标" }));
      expect(onAction).not.toHaveBeenCalled();
    },
  );

  it.each(["pointerCancel", "lostPointerCapture", "blur"] as const)(
    "ignores a release click after %s cancels a drag",
    (event) => {
      const { source, stage, onAction } = dragFixture();
      fireEvent.pointerDown(source, {
        pointerId: 3,
        clientX: 430,
        clientY: 450,
      });
      fireEvent.pointerMove(stage, {
        pointerId: 3,
        clientX: 300,
        clientY: 420,
      });
      if (event === "blur") fireEvent(window, new Event("blur"));
      else fireEvent[event](stage, { pointerId: 3 });
      fireEvent.click(source, { detail: 1 });
      expect(source.getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(screen.getByRole("button", { name: "小河目标" }));
      expect(onAction).not.toHaveBeenCalled();
    },
  );

  it("keeps the object in the scene at the edge and returns it after an outside drop", () => {
    const { source, stage, onAction } = dragFixture();
    const initialPosition = source.style.left;
    fireEvent.pointerDown(source, { pointerId: 5, clientX: 430, clientY: 450 });
    fireEvent.pointerMove(stage, {
      pointerId: 5,
      clientX: -150,
      clientY: -100,
    });
    expect(parseFloat(source.style.left)).toBeGreaterThan(0);
    expect(parseFloat(source.style.left)).toBeLessThan(20);
    expect(parseFloat(source.style.top)).toBeGreaterThan(0);
    fireEvent.pointerUp(stage, { pointerId: 5, clientX: -150, clientY: -100 });
    expect(source.style.left).toBe(initialPosition);
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(source);
    fireEvent.click(screen.getByRole("button", { name: "小河目标" }));
    finishAction();
    expect(onAction).toHaveBeenCalledExactlyOnceWith("fill-water");
  });

  it("ignores another finger releasing over the target", () => {
    const { source, stage, onAction } = dragFixture();
    fireEvent.pointerDown(source, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 430,
      clientY: 450,
    });
    fireEvent.pointerMove(stage, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 300,
      clientY: 420,
    });
    fireEvent.pointerUp(stage, {
      pointerId: 2,
      pointerType: "touch",
      clientX: 180,
      clientY: 384,
    });
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.pointerUp(stage, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 180,
      clientY: 384,
    });
    finishAction();
    expect(onAction).toHaveBeenCalledExactlyOnceWith("fill-water");
  });

  it("accepts a drop inside the visible target edge on a narrow phone", () => {
    const { source, stage, onAction } = dragFixture();
    vi.spyOn(stage, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 360,
      height: 225,
    } as DOMRect);
    const target = screen.getByRole("button", { name: "小河目标" });
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue({
      left: 35.5,
      top: 112,
      width: 64,
      height: 64,
    } as DOMRect);
    fireEvent.pointerDown(source, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 161.25,
      clientY: 168.75,
    });
    fireEvent.pointerMove(stage, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 96.5,
      clientY: 144,
    });
    fireEvent.pointerUp(stage, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 96.5,
      clientY: 144,
    });
    finishAction();
    expect(onAction).toHaveBeenCalledExactlyOnceWith("fill-water");
  });

  it("rejects a drop just outside the scene even beside a large phone target", () => {
    const { source, stage, onAction } = dragFixture("wood");
    const originalPosition = source.style.left;
    vi.spyOn(stage, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 360,
      height: 225,
    } as DOMRect);
    vi.spyOn(
      screen.getByRole("button", { name: "木牌目标" }),
      "getBoundingClientRect",
    ).mockReturnValue({
      left: 289,
      top: 148.75,
      width: 64,
      height: 64,
    } as DOMRect);
    fireEvent.pointerDown(source, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 230.25,
      clientY: 167.25,
    });
    fireEvent.pointerMove(stage, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 360.5,
      clientY: 180.75,
    });
    fireEvent.pointerUp(stage, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 360.5,
      clientY: 180.75,
    });
    expect(onAction).not.toHaveBeenCalled();
    expect(source.style.left).toBe(originalPosition);
  });

  it("returns a moving object when paused and lets it be picked up after resuming", () => {
    const { source, stage, props, rerender, onAction } = dragFixture();
    const initialPosition = source.style.left;
    fireEvent.pointerDown(source, { pointerId: 1, clientX: 430, clientY: 450 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 300, clientY: 420 });
    rerender(<ParkGame {...props} paused />);
    expect(source.style.left).toBe(initialPosition);
    rerender(<ParkGame {...props} />);
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 180, clientY: 384 });
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(source);
    fireEvent.click(screen.getByRole("button", { name: "小河目标" }));
    finishAction();
    expect(onAction).toHaveBeenCalledExactlyOnceWith("fill-water");
  });
});

describe("ParkGame fallback controls", () => {
  it.each([
    ["park", "water", "/assets/game/park-world.jpg", "小河目标"],
    ["farm", "mao", "/assets/game/farm.webp", "小猫目标"],
    ["kitchen", "mi", "/assets/game/kitchen.webp", "大米目标"],
    ["living", "men", "/assets/game/living.webp", "大门目标"],
    ["seasons", "chun", "/assets/game/seasons.webp", "春天目标"],
  ] as const)(
    "renders the %s JSON scene",
    (sceneId, task, background, targetLabel) => {
      render(
        <ParkGame
          sceneId={sceneId}
          task={task}
          completed={false}
          paused={false}
          reducedMotion={false}
          onAction={vi.fn()}
        />,
      );
      expect(
        document
          .querySelector(".park-stage, .scene-stage")
          ?.querySelector("img")
          ?.getAttribute("src"),
      ).toBe(background);
      expect(screen.getByRole("button", { name: targetLabel })).toBeTruthy();
      const buttons = document.querySelectorAll(
        ".park-control-row button, .scene-control-row button",
      );
      expect(buttons.length).toBeGreaterThanOrEqual(3);
      for (const button of buttons) {
        expect(button.querySelector("img")?.getAttribute("src")).toMatch(
          /^\/assets\/game\/pieces\/[a-z-]+\.webp$/,
        );
        expect(button.textContent).toBe("");
      }
      if (sceneId !== "park")
        expect(
          document.querySelectorAll(".scene-target-incorrect"),
        ).toHaveLength(1);
    },
  );

  it("renders a ready React scene with the supplied park background", () => {
    const onAction = vi.fn();
    render(
      <ParkGame
        task="water"
        completed={false}
        paused={false}
        reducedMotion={false}
        onAction={onAction}
      />,
    );

    const stage = document.querySelector(".park-stage");
    expect(stage?.getAttribute("data-scene-ready")).toBe("true");
    expect(
      stage?.querySelector("img[alt='小花园背景']")?.getAttribute("src"),
    ).toBe("/assets/game/park-world.jpg");
    expect(screen.getByRole("button", { name: "水壶物件" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("completes a matching source and target click sequence", () => {
    const onAction = vi.fn();

    render(
      <ParkGame
        task="water"
        completed={false}
        paused={false}
        reducedMotion={false}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /水壶.*物件/i }));
    fireEvent.click(screen.getByRole("button", { name: /小河.*目标/i }));
    expect(onAction).not.toHaveBeenCalled();
    finishAction();

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("fill-water");
    expect(screen.getByRole("status").textContent).toContain(
      "清清的水，装进水壶里。",
    );
  });

  it("does not accept a target before a source or an incorrect target", () => {
    const onAction = vi.fn();

    render(
      <ParkGame
        task="flower"
        completed={false}
        paused={false}
        reducedMotion={false}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /花坛.*目标/i }));
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("先拿起物件");

    fireEvent.click(screen.getByRole("button", { name: /水壶.*物件/i }));
    fireEvent.click(screen.getByRole("button", { name: /木牌.*目标/i }));
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("放回原处");
  });

  it("uses the same action callback for a touch drag", () => {
    const { source, stage, onAction } = dragFixture("wood");
    fireEvent.pointerDown(source, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 614,
      clientY: 446,
    });
    fireEvent.pointerMove(stage, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 856,
      clientY: 482,
    });
    fireEvent.pointerUp(stage, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 856,
      clientY: 482,
    });
    finishAction();

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("place-wood");
  });

  it("maps stage pixels to the same logical source and target coordinates", () => {
    const source = toParkWorldPoint(430, 450, {
      left: 0,
      top: 0,
      width: 960,
      height: 600,
    });
    const target = toParkWorldPoint(180, 384, {
      left: 0,
      top: 0,
      width: 960,
      height: 600,
    });

    expect(source?.x).toBeCloseTo(PARK_LAYOUT.can.x);
    expect(source?.y).toBeCloseTo(PARK_LAYOUT.can.y);
    expect(target?.x).toBeCloseTo(PARK_LAYOUT.targets.water.x);
    expect(target?.y).toBeCloseTo(PARK_LAYOUT.targets.water.y);
  });

  it("blocks DOM input while paused and keeps completed tasks inert", () => {
    const onAction = vi.fn();
    const { rerender } = render(
      <ParkGame
        task="wood"
        completed={false}
        paused
        reducedMotion
        onAction={onAction}
      />,
    );

    const source = screen.getByRole("button", { name: /木头.*物件/i });
    const target = screen.getByRole("button", { name: "木牌目标" });
    expect(source).toHaveProperty("disabled", true);
    expect(target).toHaveProperty("disabled", true);
    fireEvent.click(source);
    fireEvent.click(target);
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("游戏已暂停");

    rerender(
      <ParkGame
        task="wood"
        completed
        paused={false}
        reducedMotion
        onAction={onAction}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain(
      "一块木头，做成花园的小牌子。",
    );
    expect(screen.getByRole("button", { name: /木头.*物件/i })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("cancels a selected object when pause starts mid-interaction", () => {
    const onAction = vi.fn();
    const { rerender } = render(
      <ParkGame
        task="flower"
        completed={false}
        paused={false}
        reducedMotion={false}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /水壶.*物件/i }));
    rerender(
      <ParkGame
        task="flower"
        completed={false}
        paused
        reducedMotion={false}
        onAction={onAction}
      />,
    );
    rerender(
      <ParkGame
        task="flower"
        completed={false}
        paused={false}
        reducedMotion={false}
        onAction={onAction}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /花坛.*目标/i }));

    expect(onAction).not.toHaveBeenCalled();
  });
});
