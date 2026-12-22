import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { byId } from "../../domain/curriculum";
import { createSnapshot } from "../../domain/storage";
import { characters } from "../../data/content";
import RadicalBuilder from ".";
import { getBuilderMeta, hasCheckedStructure } from "./builderData";

const settings = {
  ...createSnapshot().settings,
  pace: "steady" as const,
  sound: false,
};
const hua = byId.get("hua")!;
const props = (practiceCount = 0) => ({
  item: hua,
  settings,
  practiceCount,
  paused: false,
  onSolved: vi.fn(),
  onEffort: vi.fn(),
  onAnswer: vi.fn(),
  effect: vi.fn(),
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("初见保留弱字形提示，选项三个且互不重复", () => {
  render(<RadicalBuilder {...props()} />);

  expect(screen.getByText("花").className).toContain(
    "radical-builder-target-hint",
  );
  const options = screen.getAllByRole("button", { name: /^部件/ });
  expect(options).toHaveLength(3);
  expect(new Set(options.map((option) => option.textContent)).size).toBe(3);
});

it("熟悉期先挖空部件并提供听音、图片和静音辅助入口", () => {
  render(<RadicalBuilder {...props(1)} />);

  expect(
    screen.queryByText("花", { selector: ".radical-builder-target" }),
  ).toBeNull();
  expect(screen.getByRole("button", { name: "听花的读音" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "听图画和解释" })).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "声音关着，和家人一起读" }),
  ).toBeTruthy();
  expect(screen.getByLabelText("第一个部件").textContent).toBe("？");
});

it("熟悉期交替挖空第二部件，拼成后公布字形并只完成一次", () => {
  const solved = vi.fn();
  render(<RadicalBuilder {...props(2)} onSolved={solved} />);

  expect(screen.getByLabelText("第二个部件").textContent).toBe("？");
  fireEvent.click(screen.getByRole("button", { name: "部件化" }));
  expect(solved).toHaveBeenCalledOnce();
  expect(
    screen.getByText("花", { selector: ".radical-builder-target" }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "部件化" }));
  expect(solved).toHaveBeenCalledOnce();
});

it("逐个覆盖现有 143 个部件字并给出三种拼槽方向", () => {
  const radicalItems = characters.filter((item) => item.radicals);
  expect(radicalItems).toHaveLength(143);
  expect(radicalItems.every((item) => hasCheckedStructure(item.id))).toBe(true);
  expect(getBuilderMeta(byId.get("hua")!).layout).toBe("上下");
  expect(getBuilderMeta(byId.get("mao")!).layout).toBe("左右");
  expect(getBuilderMeta(byId.get("tian-sky")!).layout).toBe("上下");
  expect(getBuilderMeta(byId.get("yuan")!).layout).toBe("包围");
});

it("拼槽适配晚、盒、远和部件相同的林", () => {
  expect(getBuilderMeta(byId.get("wan")!).layout).toBe("左右");
  expect(getBuilderMeta(byId.get("he-box")!).layout).toBe("上下");
  expect(getBuilderMeta(byId.get("yuan-far")!).layout).toBe("包围");
  render(<RadicalBuilder {...props()} item={byId.get("lin")!} />);
  expect(screen.getAllByRole("button", { name: /^部件/ })).toHaveLength(3);
  expect(screen.getByRole("button", { name: "部件木" })).toBeTruthy();
});
