import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSnapshot } from "../../domain/storage";
import { markKnown, record } from "../../domain/scheduler";
import MagicWorkbench from ".";

const audio = vi.hoisted(() => ({
  feedback: vi.fn(),
  stopAudio: vi.fn(),
  speakGuide: vi.fn(async () => true),
  observePlayback: () => () => {},
  speechBusy: () => false,
}));
vi.mock("../../media/audioEngine", () => audio);

const learning = createSnapshot().learning;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

it("初始展示少量积木，点击两块木头会发现林并显示成功反馈", () => {
  const onDiscover = vi.fn();
  render(
    <MagicWorkbench
      learning={learning}
      discoveries={[]}
      onDiscover={onDiscover}
      onExit={vi.fn()}
      sound={false}
      enableSfx={false}
    />,
  );

  expect(screen.getByRole("heading", { name: "汉字积木魔法台" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "积木木" })).toBeTruthy();
  expect(screen.getByText("木 ＋ 木 → 林")).toBeTruthy();
  expect(audio.speakGuide).not.toHaveBeenCalled();
  expect(onDiscover).not.toHaveBeenCalled();

  const wood = screen.getByRole("button", { name: "积木木" });
  fireEvent.click(wood);
  fireEvent.click(wood);

  expect(onDiscover).toHaveBeenCalledWith("林");
  expect(screen.getByRole("status").textContent).toContain("林");
  expect(screen.getByLabelText("成功烟花")).toBeTruthy();
});

it("错误组合温柔提示，已发现卡片可以回看且退出可用", () => {
  const onExit = vi.fn();
  render(
    <MagicWorkbench
      learning={learning}
      discoveries={["林"]}
      onDiscover={vi.fn()}
      onExit={onExit}
      sound={true}
      enableSfx={true}
    />,
  );

  fireEvent.click(screen.getAllByRole("button", { name: "积木木" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "积木日" }));
  expect(screen.getByRole("status").textContent).toContain("再试一块");
  expect(screen.getByRole("button", { name: "取下木" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "取下日" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "小兔帮忙" }));
  expect(audio.speakGuide).toHaveBeenCalledWith("magic");
  expect(screen.getByRole("button", { name: "查看奇遇发现" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "查看奇遇发现" }));
  expect(screen.getByText("两棵树，变成树林")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "退出魔法台" }));
  expect(onExit).toHaveBeenCalledOnce();
});

it("只有真正学会的字才解锁更多积木，曝光记录不算完成", () => {
  const onDiscover = vi.fn();
  render(
    <MagicWorkbench
      learning={{
        ...learning,
        progress: record(record(learning, "mu", "exposure"), "ren", "exposure")
          .progress,
      }}
      discoveries={[]}
      onDiscover={onDiscover}
      onExit={vi.fn()}
      sound={false}
      enableSfx={true}
    />,
  );

  expect(screen.queryByRole("button", { name: "积木人" })).toBeNull();
  expect(screen.getByRole("button", { name: "积木日" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "积木月" })).toBeTruthy();
});

it("家长标记的已学字会解锁新积木", () => {
  const known = markKnown(learning, ["mu", "ren"], true);
  render(
    <MagicWorkbench
      learning={known}
      discoveries={[]}
      onDiscover={vi.fn()}
      onExit={vi.fn()}
      sound={false}
      enableSfx={true}
    />,
  );
  expect(screen.getByRole("button", { name: "积木人" })).toBeTruthy();
});

it("严格模式下成功领取只回调一次，并按设置调用音效反馈", () => {
  const onDiscover = vi.fn();
  render(
    <StrictMode>
      <MagicWorkbench
        learning={learning}
        discoveries={[]}
        onDiscover={onDiscover}
        onExit={vi.fn()}
        sound={true}
        enableSfx={true}
      />
    </StrictMode>,
  );
  const wood = screen.getByRole("button", { name: "积木木" });
  fireEvent.click(wood);
  fireEvent.click(wood);
  expect(onDiscover).toHaveBeenCalledOnce();
  expect(audio.feedback).toHaveBeenCalledWith("done", true);
});

it("逆序碰字时用规范部件次序展示结果，撤下单块后可以重选", () => {
  render(
    <MagicWorkbench
      learning={learning}
      discoveries={[]}
      onDiscover={vi.fn()}
      onExit={vi.fn()}
      sound={false}
      enableSfx={true}
    />,
  );
  const tap = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  tap("积木木");
  tap("取下木");
  tap("积木月");
  tap("积木日");
  expect(screen.getByRole("status").textContent).toContain("日＋月");
  expect(screen.getByRole("status").textContent).toContain("明");
  expect(audio.feedback).not.toHaveBeenCalledWith("done", true);
});
