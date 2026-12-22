import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "./App";
import { createSnapshot } from "./domain/storage";
import { APP_STORAGE_KEY } from "./domain/store";

const dictionary = vi.hoisted(() => ({ loaded: false }));
vi.mock("./data/characters.json", async (importOriginal) => {
  dictionary.loaded = true;
  return importOriginal();
});
afterEach(cleanup);

it("恢复存档并展示首页无需完整字库，进入认字页再读取词语和读音", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const snap = createSnapshot();
  snap.settings.setupDone = true;
  snap.learning.parentKnown = ["ri"];
  snap.settings.sound = false;
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snap));
  render(<App />);
  expect(screen.queryByRole("button", { name: "认识日" })).toBeNull();
  const learn = screen.getByRole("button", { name: "认识水" });
  expect(dictionary.loaded).toBe(false);
  fireEvent.click(learn);
  expect(
    await screen.findByRole(
      "button",
      { name: "听水的读音" },
      { timeout: 3000 },
    ),
  ).toBeTruthy();
  expect(dictionary.loaded).toBe(true);
});
