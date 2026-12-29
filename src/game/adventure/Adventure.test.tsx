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
import { reading } from "./island";
import Adventure from "./Adventure";

vi.mock("../../media/audioEngine", () => ({
  currentPlayback: () => 1,
  observePlayback: () => () => {},
  speechBusy: () => false,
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
  g.emit("sign", "mill");
  g.emit("sign", "fox");
  g.emit("friend", "bear");
  g.emit("visit", "__proto__");
  g.emit("receive", "mill");
  g.emit("independent", "fang");
  g.emit("place", "broken");
  expect(g.action).not.toHaveBeenCalled();
  g.emit("item", "cottage");
  expect(g.last().paused).toBe(true);
  expect(dialog().getByText("fáng")).toBeTruthy();
  expect(playSequence).toHaveBeenCalledOnce();
  choose("读一读，房，房子");
  expect(playSequence).toHaveBeenLastCalledWith(
    [reading("cottage")],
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

it.each(["日", "水"])("先点%s，倒影需要两个字，点水波、重玩、返回不改变岛屿和学习进度", (first) => {
  const g = start();
  g.emit("ready");
  const original = g.progress();
  click("把太阳藏进水里");
  expect(g.last().mode).toBe("pond");
  expect(playSequence).toHaveBeenLastCalledWith(["island/pond"], 175);
  const sun = "日，日光", water = "水，水花";
  const a = first === "日" ? sun : water;
  const b = first === "日" ? water : sun;
  click(a);
  expect(playSequence).toHaveBeenLastCalledWith(
    a === sun
      ? ["island/words/ri-2", "island/sunrise"]
      : ["island/words/shui-2"], 175,
  );
  click(a);
  expect(screen.queryByLabelText("点点水中的太阳")).toBeNull();
  click(b);
  expect(playSequence).toHaveBeenLastCalledWith(
    [b === sun ? "island/words/ri-2" : "island/words/shui-2", "island/reflection"], 175,
  );
  const p = g.last().pond;
  expect(p).toMatchObject({ sun: true, water: true });
  click("点点水中的太阳");
  expect(g.last().pond.ripples).toBe(p.ripples + 1);
  click("再玩一次");
  expect(g.last().pond).toEqual({ sun: false, water: false, ripples: 0 });
  g.emit("visit", "deer");
  g.emit("sight", "sea");
  g.emit("item", "cottage");
  click("回到星灯岛");
  expect(g.last().mode).toBe("walk");
  expect(g.last().pond).toBeUndefined();
  expect(g.action).not.toHaveBeenCalled();
  expect(g.progress()).toBe(original);
});

it("画牌只在小兔家散步时可用，静音提示尊重暂停和休息", () => {
  vi.useFakeTimers();
  const g = start({ sound: false });
  g.emit("ready");
  g.emit("visit", "deer");
  g.emit("pond");
  expect(g.last().mode).toBe("walk");
  g.emit("visit", "home");
  g.emit("pond");
  click("水，水花");
  click("暂停");
  expect(g.last().paused).toBe(true);
  act(() => vi.advanceTimersByTime(20000));
  const sun = screen.getByLabelText("日，日光");
  expect(sun.getAttribute("data-help")).toBe("0");
  choose("继续玩");
  expect(g.last().pond.water).toBe(true);
  act(() => vi.advanceTimersByTime(5100));
  expect(sun.getAttribute("data-help")).toBe("1");
  click("日，日光");
  g.expire();
  expect(g.last().paused).toBe(true);
  expect(dialog().getByText("到休息时间啦")).toBeTruthy();
  expect(playSequence).not.toHaveBeenCalled();
  choose("回花园");
  expect(g.exit).toHaveBeenCalledOnce();
});

it("点字牌直接读一遍，隐藏字牌、走近物件、互动和换区时不读", () => {
  const g = start();
  g.emit("ready");
  vi.mocked(playSequence).mockClear();
  click("显示汉字牌");
  g.emit("sign", "chair");
  g.emit("sight", "road");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByLabelText("读一读，小路")).toBeNull();
  click("显示汉字牌");
  g.emit("riding", "chair");
  g.emit("visit", "fox");
  g.emit("friend", "fox");
  choose("关闭");
  g.emit("item", "mill");
  choose("关闭");
  expect(playSequence).not.toHaveBeenCalled();
  g.emit("sign", "mill");
  expect(playSequence).toHaveBeenCalledExactlyOnceWith(["island/words/feng-0"], 175);
  choose("关闭");
  g.emit("sign", "fox");
  expect(playSequence).toHaveBeenLastCalledWith([reading("fox")], 175);
  choose("关闭");
  click("回家");
  expect(playSequence).toHaveBeenCalledTimes(2);
});

it("根据实物找字，可重听和重试，答对后领礼物、回家、摆放、移动和收起", () => {
  const g = start();
  g.emit("ready");
  click("地图");
  choose("找狐狸");
  expect(g.last().zone).toBe("fox");
  expect(playSequence).toHaveBeenCalledOnce();
  choose("认识风车");
  expect(playSequence).toHaveBeenLastCalledWith(
    [reading("mill")],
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
  vi.mocked(playSequence).mockClear();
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
  expect(playSequence).not.toHaveBeenCalled();
  click("再听，椅子");
  expect(playSequence).toHaveBeenLastCalledWith([reading("chair")], 175);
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

it("点实景只发现，不打断当前语音，点词卡才读。图鉴可回顾但不添加发现", () => {
  const g = start();
  g.emit("ready");
  vi.mocked(playSequence).mockClear();
  vi.mocked(stopAudio).mockClear();
  g.emit("sight", "grass");
  g.emit("sight", "road");
  g.emit("sight", "bridge");
  g.emit("sight", "bridge");
  expect(g.last().paused).toBe(false);
  expect(playSequence).not.toHaveBeenCalled();
  expect(stopAudio).not.toHaveBeenCalled();
  click("读一读，小桥");
  expect(playSequence).toHaveBeenCalledExactlyOnceWith([reading("bridge")], 175);
  expect(g.last().paused).toBe(true);
  choose("关闭");
  click("汉字图鉴");
  choose("岛上发现 3/17");
  expect(playSequence).toHaveBeenCalledOnce();
  choose("看看花朵");
  expect(playSequence).toHaveBeenLastCalledWith([reading("flowers")], 175);
  expect(dialog().getByText(/风铃坡的小花丛/)).toBeTruthy();
  choose("关闭");
  expect(dialog().getByText("岛上发现 3/17")).toBeTruthy();
  expect(g.progress().discovered).toEqual(["grass", "road", "bridge"]);
  choose("关闭");
  click("变成夜晚");
  click("变成白天");
  expect(playSequence).toHaveBeenCalledTimes(2);
  expect(g.progress().discovered).toEqual(["grass", "road", "bridge", "dusk", "day"]);
});
