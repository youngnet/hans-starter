import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../App";
import { dayKey } from "../domain/scheduler";
import { createSnapshot } from "../domain/storage";
import { APP_STORAGE_KEY } from "../domain/store";
import type Adventure from "../game/adventure/Adventure";

const loaded = vi.hoisted(() => vi.fn());
vi.mock("../game/adventure/Adventure", () => {
  loaded();
  return {
    default: ({
      progress,
      onAction,
      onExit,
    }: ComponentProps<typeof Adventure>) => (
      <main>
        <button onClick={() => onAction({ type: "visit", zone: "cat" })}>
          {progress.zone}
        </button>
        <button onClick={() => onExit()}>结束冒险</button>
      </main>
    ),
  };
});

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(history, "back").mockImplementation(() => {});
});
afterEach(cleanup);

it("点击家园冒险才加载游戏，两个入口共享检查点并分别返回原页", async () => {
  const snapshot = createSnapshot();
  snapshot.settings.setupDone = true;
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snapshot));
  const home = render(<App />);
  expect(loaded).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "家园冒险" }));
  fireEvent.click(await screen.findByRole("button", { name: "home" }));
  expect(loaded).toHaveBeenCalledOnce();
  expect(screen.queryByRole("navigation")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "结束冒险" }));
  expect(window.location.hash).toBe("#home");
  expect(screen.getByRole("button", { name: "去公园种花" })).toBeTruthy();
  home.unmount();

  window.history.replaceState(null, "", "/#games");
  render(<App />);
  const entry = await screen.findByRole(
    "button",
    { name: "家园冒险" },
    { timeout: 3000 },
  );
  expect(entry.textContent).toContain("星灯岛");
  fireEvent.click(entry);
  expect(screen.getByRole("button", { name: "cat" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "结束冒险" }));
  expect(window.location.hash).toBe("#games");
  expect(screen.getByRole("button", { name: "汉字积木魔法台" })).toBeTruthy();
});

it("休息时从游乐场地址也不能进入家园冒险", () => {
  const snapshot = createSnapshot();
  snapshot.settings.setupDone = true;
  snapshot.settings.sound = false;
  snapshot.learning.days[dayKey(Date.now())] = {
    sessions: 1,
    ids: ["ri"],
    seconds: 900,
  };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snapshot));
  window.history.replaceState(null, "", "/#games");
  render(<App />);
  expect(screen.getByRole("button", { name: "小兔睡着了" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "家园冒险" })).toBeNull();
});
