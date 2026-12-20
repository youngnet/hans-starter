import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { books } from "../domain/books";
import { accessories } from "../domain/garden";
import { CompletionReward } from "./Celebration";

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const reward = {
  mode: "learn" as const,
  count: 3,
  newBadgeIds: ["learn" as const],
  badges: { learn: { earnedAt: 100 } },
  effect: vi.fn(),
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("同时收到来信、配饰和徽章时只拆信，看到书名再进入阅读", () => {
  const read = vi.fn();
  render(
    <CompletionReward
      {...reward}
      newBook={books[0]}
      newAccessory={accessories[0]}
      onRead={read}
    />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: "解开蝴蝶结" })).toBeNull();
  const letter = button("拆开绘本来信");
  letter.focus();
  fireEvent.click(letter);
  expect(read).not.toHaveBeenCalled();
  expect(screen.getByText("月亮下水了")).toBeTruthy();
  expect(button(/马上读故事/)).toBe(document.activeElement);
  fireEvent.click(button(/马上读故事/));
  expect(read).toHaveBeenCalledWith(books[0]);
  expect(reward.effect.mock.calls).toEqual([["letter"]]);
});

it("两次拆礼后才可穿戴，快速点击只穿戴一次并保留配饰名称", () => {
  const wear = vi.fn();
  render(
    <CompletionReward
      {...reward}
      newAccessory={accessories[0]}
      onWear={wear}
    />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(button("解开蝴蝶结"));
  fireEvent.click(button("打开礼盒"));
  expect(wear).not.toHaveBeenCalled();
  const putOn = button("戴上小花胸针");
  fireEvent.click(putOn);
  fireEvent.click(putOn);
  expect(wear).toHaveBeenCalledOnce();
  expect(wear).toHaveBeenCalledWith(accessories[0]);
  expect(screen.getByRole("status").textContent).toContain("小花胸针");
  expect(reward.effect.mock.calls).toEqual([["ribbon"], ["badge"], ["bloom"]]);
});

it("主题章升阶拆盒展示新等级，可直接收下，回看不会重播拆盒", () => {
  render(
    <CompletionReward
      {...reward}
      newBadgeIds={["theme-park"]}
      badges={{
        ...reward.badges,
        "theme-park": { earnedAt: 1, tier: 2, upgradedAt: 200 },
      }}
    />,
  );
  expect(button("开心收下")).toBeTruthy();
  fireEvent.click(button("解开蝴蝶结"));
  fireEvent.click(button("打开礼盒"));
  expect(screen.getByText(/升级为白银/)).toBeTruthy();
  expect(reward.effect.mock.calls).toEqual([["ribbon"], ["badge"]]);
  fireEvent.click(button("开心收下"));
  fireEvent.click(button("看看这枚徽章"));
  expect(screen.getByRole("heading", { name: "公园寻宝" })).toBeTruthy();
  expect(button("翻看徽章")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "解开蝴蝶结" })).toBeNull();
});
