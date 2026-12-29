import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { record } from "../../domain/scheduler";
import { createSnapshot } from "../../domain/storage";
import GardenHome from ".";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function firstRound(at = Date.now()) {
  const { learning, wardrobe, gardenDecor } = createSnapshot();
  const day = record(learning, "ri", "independent", at);
  return {
    state: record(day, "shui", "assisted", at),
    status: "done" as const,
    daily: [
      { id: "ri", char: "日" },
      { id: "shui", char: "水" },
    ],
    resting: false,
    bedtime: false,
    booksAllowed: true,
    listen: vi.fn(),
    shelf: {},
    due: [],
    wardrobe,
    gardenDecor,
    onWear: vi.fn(),
    sound: false,
    enableSfx: false,
    start: vi.fn(),
    explore: vi.fn(),
    parkLabel: "去公园种花",
    startPark: vi.fn(),
    startAdventure: vi.fn(),
  };
}

const ripple = () => document.querySelector(".garden-adventure .garden-ripple");

it("学完日水后只提示一次，孩子自己点原入口进岛，各档案互不影响", () => {
  vi.useFakeTimers();
  const props = firstRound();
  const first = render(
    <StrictMode>
      <GardenHome {...props} />
    </StrictMode>,
  );
  expect(ripple()).toBeTruthy();
  expect(props.startAdventure).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "家园冒险" }));
  expect(props.startAdventure).toHaveBeenCalledOnce();
  first.unmount();
  const second = render(<GardenHome {...props} />);
  expect(ripple()).toBeNull();
  const profile = { id: "kid-two", name: "二宝", avatar: "bear" as const };
  second.rerender(<GardenHome {...props} profile={profile} />);
  expect(ripple()).toBeTruthy();
  act(() => vi.advanceTimersByTime(4300));
  expect(ripple()).toBeNull();
  expect(screen.getByText("今日小任务完成啦")).toBeTruthy();
});

it("休息、弹窗、续玩和日后复习均不触发邀请", () => {
  const profile = { id: "kid-three", name: "三宝", avatar: "cat" as const };
  const props = { ...firstRound(), profile };
  const { rerender } = render(<GardenHome {...props} resting />);
  expect(screen.queryByRole("button", { name: "家园冒险" })).toBeNull();
  rerender(<GardenHome {...props} blocked />);
  expect(ripple()).toBeNull();
  rerender(<GardenHome {...props} status="resume" />);
  expect(ripple()).toBeNull();
  rerender(<GardenHome {...props} daily={props.daily.slice(0, 1)} />);
  expect(ripple()).toBeNull();
  const past = firstRound(Date.now() - 2 * 86_400_000);
  rerender(<GardenHome {...past} profile={profile} />);
  expect(ripple()).toBeNull();
  rerender(<GardenHome {...props} />);
  expect(ripple()).toBeTruthy();
});
