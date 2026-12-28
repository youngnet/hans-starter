import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WardrobeDialog } from "./Wardrobe";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

function openWardrobe() {
  const onWear = vi.fn();
  render(
    <WardrobeDialog
      wardrobe={{ equipped: { head: "straw" }, unlocked: ["straw", "flower"] }}
      completed={5}
      onWear={onWear}
      onClose={() => {}}
      effects={false}
    />,
  );
  return onWear;
}
const tap = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const outfit = () =>
  Array.from(document.querySelectorAll("[data-accessory]"), (item) =>
    item.getAttribute("data-accessory"),
  ).sort();

it("三个部位可一起试戴，换动作保留整套，结束试戴恢复原装", () => {
  const wear = openWardrobe();
  expect(
    screen.getByRole("button", { name: "颈饰" }).getAttribute("aria-pressed"),
  ).toBe("true");
  tap("头饰");
  tap("试戴星月冠");
  tap("颈饰");
  tap("试戴小黄雨衣");
  tap("手持");
  tap("试戴小风车");
  expect(outfit()).toEqual(["cape", "crown", "pinwheel"]);
  tap("换个动作");
  expect(document.querySelector("[data-mood=wave]")).toBeTruthy();
  expect(outfit()).toEqual(["cape", "crown", "pinwheel"]);
  tap("结束全部试戴");
  expect(outfit()).toEqual(["straw"]);
  expect(wear).not.toHaveBeenCalled();
});

it("试戴时选回原来的装备不会误卸，其他部位仍可试戴或穿戴", () => {
  const wear = openWardrobe();
  tap("头饰");
  tap("试戴小花环");
  tap("颈饰");
  tap("试戴蝴蝶结");
  tap("头饰");
  tap("戴上小草帽");
  expect(outfit()).toEqual(["bow", "straw"]);
  expect(wear).not.toHaveBeenCalled();
  tap("收起小草帽");
  tap("颈饰");
  tap("戴上小花胸针");
  expect(wear.mock.calls).toEqual([["straw"], ["flower"]]);
});
