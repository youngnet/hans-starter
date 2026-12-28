import { useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSnapshot } from "../../domain/storage";
import { playSequence, speakStory, stopAudio } from "../../media/audioEngine";
import { transitionAdventure, type AdventureAction } from "./progress";
import { readings } from "./island";
import Adventure from "./Adventure";

vi.mock("../../media/audioEngine", () => ({
  currentPlayback: () => 1,
  playSequence: vi.fn(() => new Promise(() => {})),
  speakStory: vi.fn(),
  stopAudio: vi.fn(),
  speakGuide: vi.fn(),
  feedback: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function start({
  known = false,
  sound = true,
  extra = false,
  resting = false,
} = {}) {
  const { adventure, learning } = createSnapshot();
  if (known) learning.parentKnown.push("feng");
  const action = vi.fn(),
    exit = vi.fn();
  let saved = adventure;
  function Host({ expired }: { expired: boolean }) {
    const [progress, set] = useState(adventure);
    saved = progress;
    function dispatch(event: AdventureAction) {
      action(event);
      set((current) => transitionAdventure(current, event));
    }
    return (
      <Adventure
        fromGames
        learning={learning}
        progress={progress}
        sound={sound}
        pinyin
        enableSfx={false}
        resting={expired}
        extra={extra}
        onAction={dispatch}
        onExit={exit}
      />
    );
  }
  const view = render(<Host expired={resting} />);
  const frame = screen.getByTitle("星灯岛") as HTMLIFrameElement;
  const receive = vi.fn();
  Object.assign(frame.contentWindow!, { HanziAdventure: { receive } });
  const emit = (type: string, value?: string) =>
    fireEvent(frame, new CustomEvent("adventure", { detail: { type, value } }));
  const last = () => JSON.parse(receive.mock.calls.at(-1)![0]);
  return {
    action,
    exit,
    frame,
    emit,
    last,
    progress: () => saved,
    expire: () => view.rerender(<Host expired />),
  };
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const dialog = () => within(screen.getByRole("dialog"));
const choose = (name: string) =>
  fireEvent.click(dialog().getByRole("button", { name }));

it("只从当前画布接收与进度匹配的事件，切后台冻结世界并暂停语音，恢复后继续", () => {
  const g = start();
  g.emit("visit", "cat");
  expect(g.action).not.toHaveBeenCalled();
  g.emit("ready");
  expect(g.last()).toMatchObject({
    mode: "walk",
    zone: "home",
    paused: false,
    signs: true,
  });
  g.emit("item", "car");
  g.emit("friend", "bear");
  g.emit("visit", "__proto__");
  g.emit("receive", "mill");
  g.emit("independent", "fang");
  g.emit("place", "broken");
  expect(g.action).not.toHaveBeenCalled();
  g.emit("item", "cottage");
  expect(g.last().paused).toBe(true);
  expect(dialog().getByText("fáng")).toBeTruthy();
  expect(playSequence).toHaveBeenLastCalledWith(
    readings("cottage"),
    expect.any(Number),
  );
  choose("听讲解");
  expect(speakStory).toHaveBeenCalledWith("fang");
  g.emit("visit", "fox");
  expect(g.action).not.toHaveBeenCalled();
  fireEvent(window, new Event("pagehide"));
  expect(stopAudio).toHaveBeenCalled();
  choose("继续玩");
  expect(dialog().getByText("一起读一读")).toBeTruthy();
  choose("关闭");
  expect(g.last().paused).toBe(false);
  g.emit("pause");
  choose("回游乐场");
  expect(g.exit).toHaveBeenCalledOnce();
});

it("根据实物找字，可重听和重试，答对后领礼物、回家、摆放、移动和收起", () => {
  const g = start();
  g.emit("ready");
  click("地图");
  choose("找狐狸");
  expect(g.last().zone).toBe("fox");
  choose("认识风车");
  expect(playSequence).toHaveBeenLastCalledWith(
    readings("mill"),
    expect.any(Number),
  );
  choose("找一找");
  const other = dialog()
    .getAllByRole("button", { name: /^选/ })
    .find((btn) => btn.textContent !== "风")!;
  fireEvent.click(other);
  expect(g.progress().gifts).toEqual([]);
  expect(dialog().getByText(/再看看/)).toBeTruthy();
  choose("再听一次，风车");
  choose("选风");
  expect(g.progress().gifts).toEqual(["mill"]);
  choose("回家布置");
  expect(g.last()).toMatchObject({
    zone: "home",
    selected: "mill",
    mode: "design",
  });
  const drop = (id: string, col: number, row: number) =>
    g.emit("place", JSON.stringify({ id, col, row }));
  g.emit("place", "not a drop");
  drop("lamp", 3, 1);
  drop("mill", 1, 1);
  drop("mill", 5, 4);
  expect(g.progress().layout).toHaveLength(4);
  drop("mill", 3, 1);
  click("翻面");
  expect(g.progress().layout.at(-1)).toEqual({
    id: "mill",
    col: 3,
    row: 1,
    flipped: true,
  });
  drop("chair", 0, 4);
  expect(g.last().selected).toBe("chair");
  click("收起");
  expect(g.progress().layout.some((item) => item.id === "chair")).toBe(false);
  click("物品");
  choose("布置椅子");
  click("帮我摆");
  expect(g.progress().layout.at(-1)?.id).toBe("chair");
  click("完成");
  expect(g.last().mode).toBe("walk");
});

it("熟字可以直接领取，三件齐全后附赠游乐设施，图鉴可重读已获得的字", () => {
  const g = start({ known: true });
  g.emit("ready");
  g.emit("visit", "fox");
  g.emit("item", "mill");
  choose("带回家");
  choose("继续逛逛");
  for (const [id, char] of [
    ["clock", "钟"],
    ["lamp", "灯"],
  ]) {
    g.emit("item", id);
    choose("找一找");
    choose("选" + char);
    if (id === "clock") choose("继续逛逛");
  }
  expect(
    dialog().getByRole("button", { name: "听一听，星星摩天轮" }),
  ).toBeTruthy();
  choose("回家布置");
  expect(g.last().selected).toBe("wheel");
  click("帮我摆");
  click("完成");
  click("汉字图鉴");
  choose("看看星星摩天轮");
  expect(dialog().getByRole("button", { name: "玩一玩" })).toBeTruthy();
  choose("关闭");
  expect(dialog().getByText(/汉字图鉴/)).toBeTruthy();
});

it("静音仍能看图配字和在场景中找物，错选给线索，只记录实际找到的物件", () => {
  const g = start({ sound: false });
  g.emit("ready");
  click("变成夜晚");
  click("显示汉字牌");
  expect(g.last()).toMatchObject({ night: true, signs: false });
  click("看字找物");
  const char = document.querySelector(".isle-prompt b")?.textContent;
  const id = (
    { 房: "cottage", 树: "tree", 椅: "chair", 球: "ball" } as Record<
      string,
      string
    >
  )[char!];
  g.emit("guess", "car");
  g.emit("guess", id === "chair" ? "tree" : "chair");
  expect(g.progress().found).toEqual([]);
  expect(screen.getByText("再试一试")).toBeTruthy();
  g.emit("guess", id);
  expect(g.progress().found).toEqual([id]);
  choose("再找一个");
  expect(document.querySelector(".isle-prompt b")?.textContent).not.toBe(char);
  click("完成");
  click("地图");
  choose("找小猫");
  choose("认识小船");
  choose("找一找");
  expect(dialog().getByText(/看看图片/)).toBeTruthy();
  expect(playSequence).not.toHaveBeenCalled();
});

it("场景出错可重新加载，已卸载画布和超时不能继续改变存档", () => {
  vi.useFakeTimers();
  const g = start();
  g.emit("failed");
  expect(screen.getByText(/暂时打不开/)).toBeTruthy();
  click("再试一次");
  expect(screen.getByTitle("星灯岛")).not.toBe(g.frame);
  g.emit("ready");
  act(() => vi.advanceTimersByTime(45001));
  expect(screen.getByText(/暂时打不开/)).toBeTruthy();
  expect(g.action).not.toHaveBeenCalled();
});

it("达到家长设置的时长后不再接受操作，开放世界不会无限延长", () => {
  const g = start();
  g.emit("ready");
  click("地图");
  g.expire();
  expect(dialog().getByText("到休息时间啦")).toBeTruthy();
  expect(g.last().paused).toBe(true);
  g.emit("visit", "cat");
  expect(g.action).not.toHaveBeenCalled();
  choose("回花园");
  expect(g.exit).toHaveBeenCalledOnce();
});

it("家长许可的额外一轮有明确终点，暂停和等待加载不消耗这一轮", () => {
  vi.useFakeTimers();
  const g = start({ extra: true, resting: true });
  act(() => vi.advanceTimersByTime(20000));
  g.emit("ready");
  expect(g.last().paused).toBe(false);
  act(() => vi.advanceTimersByTime(30000));
  click("返回上一页");
  act(() => vi.advanceTimersByTime(90000));
  choose("继续玩");
  act(() => vi.advanceTimersByTime(59000));
  expect(g.last().paused).toBe(false);
  act(() => vi.advanceTimersByTime(1100));
  expect(dialog().getByText("到休息时间啦")).toBeTruthy();
});

it("点实景先听词且不中断走路，图鉴能回顾，但仅预览不能添加发现", () => {
  const g = start();
  g.emit("ready");
  g.emit("sight", "bridge");
  expect(g.last().paused).toBe(false);
  expect(playSequence).toHaveBeenLastCalledWith(
    readings("bridge"),
    expect.any(Number),
  );
  click("读一读，小桥");
  expect(g.last().paused).toBe(true);
  choose("关闭");
  click("汉字图鉴");
  choose("岛上发现 1/17");
  choose("看看花朵");
  expect(dialog().getByText(/风铃坡的小花丛/)).toBeTruthy();
  choose("关闭");
  expect(dialog().getByText("岛上发现 1/17")).toBeTruthy();
  expect(g.progress().discovered).toEqual(["bridge"]);
  choose("关闭");
  click("变成夜晚");
  click("变成白天");
  expect(g.progress().discovered).toEqual(["bridge", "dusk", "day"]);
});
