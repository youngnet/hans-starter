import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { byId } from "../../domain/curriculum";
import { record } from "../../domain/scheduler";
import { createSnapshot } from "../../domain/storage";
import SessionRunner from "./index";
import RadicalBuilder from "../../activities/RadicalBuilder";
import SentenceFill from "../../activities/SentenceFill";
import { AudioQuiz } from "../../activities/AudioQuiz";

const ri = byId.get("ri")!,
  hua = byId.get("hua")!,
  shan = byId.get("shan")!;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const files: string[] = [];
const stopped: string[] = [];
const play = vi.fn(async () => {});
const settings = { ...createSnapshot().settings, enableStroke: false };
const shared = {
  item: ri,
  settings,
  paused: false,
  onEffort: vi.fn(),
  onAnswer: vi.fn(),
  onSolved: vi.fn(),
  effect: vi.fn(),
};
beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  vi.stubGlobal(
    "Audio",
    class {
      src: string;
      constructor(src: string) {
        this.src = src.split("?")[0];
        files.push(this.src);
      }
      play = play;
      currentTime = 0;
      duration = 5;
      pause() {
        stopped.push(this.src);
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  files.length = 0;
  stopped.length = 0;
});

it("先让孩子认识全部字再动手，词语独立发音，暂停后保留当前步骤", () => {
  const record = vi.fn();
  render(
    <SessionRunner
      items={[ri, shan, hua]}
      settings={settings}
      learning={createSnapshot().learning}
      onRecord={record}
      onStrokeComplete={vi.fn()}
      onFinish={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
      onToggleSound={vi.fn()}
    />,
  );
  click("听日历");
  expect(files).toEqual(["/audio/words/ri-1.m4a"]);
  click("下一个字");
  expect(screen.getByText("你好，山！")).toBeTruthy();
  click("暂停");
  click("继续玩");
  click("下一个字");
  expect(screen.getByText("你好，花！")).toBeTruthy();
  expect(screen.queryAllByRole("button", { name: /^答案/ })).toHaveLength(0);
  click("动手玩");
  expect(record.mock.calls.map((c) => c.slice(0, 2))).toEqual([
    ["ri", "exposure"],
    ["shan", "exposure"],
    ["hua", "exposure"],
  ]);
  expect(button("听日历")).toBeTruthy();
});

it("干扰部件不合成，正确拼字只完成一次", () => {
  const solved = vi.fn();
  const item = {
    ...hua,
    radicals: { parts: ["艹", "化"], distractor: "口", hint: "头顶长出小草。" },
  };
  render(
    <RadicalBuilder
      settings={settings}
      item={item}
      onSolved={solved}
      effect={vi.fn()}
    />,
  );
  click("部件口");
  expect(solved).not.toHaveBeenCalled();
  click("部件化");
  expect(solved).toHaveBeenCalledOnce();
  expect(screen.getByText("头顶长出小草。")).toBeTruthy();
});
it("例句所有同字均遮住，不重复记录误选，补全后再朗读", () => {
  render(
    <SentenceFill {...shared} item={{ ...ri, sentence: "日日看日出。" }} />,
  );
  expect(screen.getAllByLabelText("空格")).toHaveLength(3);
  const wrong = screen
    .getAllByRole("button", { name: /^填入/ })
    .find((b) => b.ariaLabel !== "填入日")!;
  fireEvent.click(wrong);
  fireEvent.click(wrong);
  click("填入日");
  expect(shared.onAnswer.mock.calls.map((c) => c[0])).toEqual([
    "incorrect",
    "assisted",
  ]);
  expect(screen.queryAllByLabelText("空格")).toHaveLength(0);
  expect(files).toContain("/audio/sentences/ri.m4a");
});
it.each(["mute", "no-play", "hint", "error", "pause", "correct"])(
  "听音证据 %s 只允许无提示且成功播放的首答独立升级",
  async (kind) => {
    const props = {
      ...shared,
      settings: { ...settings, sound: kind !== "mute" },
      stage: "sprout" as const,
    };
    const view = render(<AudioQuiz {...props} />);
    if (kind === "error") play.mockRejectedValueOnce(Error("missing"));
    if (!["mute", "no-play"].includes(kind)) {
      click("听题目");
      if (kind === "error") await screen.findByText(/暂时无法播放/);
      else
        await waitFor(() =>
          expect(shared.onEffort).toHaveBeenCalledWith("listening"),
        );
    }
    if (kind === "pause") {
      view.rerender(<AudioQuiz {...props} paused />);
      view.rerender(<AudioQuiz {...props} />);
    }
    if (kind === "hint") click("看看图片提示");
    click("答案日");
    expect(shared.onAnswer.mock.calls[0][0]).toBe(
      kind === "correct" ? "independent" : "assisted",
    );
  },
);

it("听小兔讲玩法会取消尚未开始的题目发音，不获得独立答题证明", async () => {
  let start!: () => void;
  play.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        start = resolve;
      }),
  );
  const record = vi.fn();
  render(
    <SessionRunner
      mode="listen"
      items={[ri]}
      settings={settings}
      learning={createSnapshot().learning}
      onRecord={record}
      onStrokeComplete={vi.fn()}
      onFinish={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
      onToggleSound={vi.fn()}
    />,
  );
  click("听题目");
  click("听怎么玩");
  expect(files.at(-1)).toBe("/audio/guides/listen.m4a");
  start();
  await new Promise((resolve) => setTimeout(resolve, 0));
  click("答案日");
  expect(record.mock.calls[0][1]).toBe("assisted");
});

it("填空后的自动朗读不授予主动听读徽章", async () => {
  render(<SentenceFill {...shared} />);
  click("填入日");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(shared.onEffort).not.toHaveBeenCalled();
});

it("结算时上题卸载不会切断小兔的结束语", () => {
  render(
    <SessionRunner
      mode="listen"
      items={[ri]}
      settings={settings}
      learning={createSnapshot().learning}
      onRecord={vi.fn()}
      onStrokeComplete={vi.fn()}
      onFinish={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
      onToggleSound={vi.fn()}
    />,
  );
  click("答案日");
  click("继续");
  expect(files.at(-1)).toBe("/audio/guides/done.m4a");
  expect(stopped).not.toContain("/audio/guides/done.m4a");
});

it.each([true, false])(
  "字形故事遵循声音开关 %s，关闭故事不推进，切到后台后暂停",
  async (sound) => {
    const record = vi.fn();
    render(
      <SessionRunner
        items={[ri]}
        settings={{ ...settings, sound, pinyin: true, enableSfx: false }}
        learning={createSnapshot().learning}
        onRecord={record}
        onStrokeComplete={vi.fn()}
        onFinish={vi.fn()}
        onEarnBadge={vi.fn()}
        onExit={vi.fn()}
        onToggleSound={vi.fn()}
      />,
    );
    click("变一变");
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "50" } });
    expect(files).toEqual(sound ? ["/audio/guides/morph-ri.m4a"] : []);
    expect(screen.getAllByText(ri.pinyin)).toHaveLength(2);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(slider.hasAttribute("disabled")).toBe(true);
    if (sound) expect(stopped).toContain("/audio/guides/morph-ri.m4a");
    click("继续玩");
    expect(slider.getAttribute("value")).toBe("50");
    click("关闭");
    expect(screen.getByText("你好，日！")).toBeTruthy();
    expect(record).not.toHaveBeenCalled();
  },
);

it("开口跟读先听示范，跳过或拒绝麦克风也能继续，跟读不计答题", async () => {
  const record = vi.fn();
  const getUserMedia = vi.fn(async () => {
    throw new DOMException("", "NotAllowedError");
  });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      close = async () => {};
    },
  );
  try {
    render(
      <SessionRunner
        items={[hua, ri]}
        settings={{ ...settings, enableSfx: false }}
        learning={createSnapshot().learning}
        onRecord={record}
        onStrokeComplete={vi.fn()}
        onFinish={vi.fn()}
        onEarnBadge={vi.fn()}
        onExit={vi.fn()}
        onToggleSound={vi.fn()}
      />,
    );
    click("开口跟读");
    expect(files.at(-1)).toBe("/audio/hua.m4a");
    expect(getUserMedia).not.toHaveBeenCalled();
    click("开始跟读");
    expect(await screen.findByText(/没有麦克风权限/)).toBeTruthy();
    click("和家人读完了");
    expect(screen.getByText(/小花开啦/)).toBeTruthy();
    click("再读一次");
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(button("开始跟读")).toBeTruthy();
    click("和家人读完了");
    click("回到字卡");
    expect(record).not.toHaveBeenCalled();
    click("开口跟读");
    click("这次跳过");
    expect(getUserMedia).toHaveBeenCalledOnce();
    click("下一个字");
    expect(record.mock.calls).toEqual([["hua", "exposure"]]);
    expect(screen.getByText("你好，日！")).toBeTruthy();
  } finally {
    Reflect.deleteProperty(navigator, "mediaDevices");
  }
});

it("从动手进入辨认自动播题，进度单向递增，不冒充主动听读", async () => {
  const earn = vi.fn(),
    record = vi.fn();
  render(
    <SessionRunner
      items={[ri]}
      settings={settings}
      learning={createSnapshot().learning}
      onRecord={record}
      onStrokeComplete={vi.fn()}
      onFinish={vi.fn()}
      onEarnBadge={earn}
      onExit={vi.fn()}
      onToggleSound={vi.fn()}
    />,
  );
  const step = () =>
    screen.getByRole("progressbar").getAttribute("aria-valuenow");
  expect(step()).toBe("1");
  click("动手玩");
  click("听日历");
  click("继续");
  expect(step()).toBe("3");
  await waitFor(() => expect(files.at(-1)).toBe("/audio/ri.m4a"));
  expect(stopped).not.toContain("/audio/ri.m4a");
  expect(earn).not.toHaveBeenCalled();
  click("答案日");
  expect(record.mock.calls.at(-1)?.[1]).toBe("independent");
  click("继续");
  expect(step()).toBe("4");
  expect(files.at(-1)).toBe("/audio/sentences/ri.m4a");
});

it("常规轮浇水后按真实阶段逐字点读，不额外结算或写入进度", () => {
  const learning = record(createSnapshot().learning, ri.id, "assisted");
  const finish = vi.fn();
  const answer = vi.fn();
  render(
    <SessionRunner
      mode="listen"
      items={[ri]}
      learning={learning}
      settings={{ ...settings, sound: false }}
      onRecord={answer}
      onStrokeComplete={vi.fn()}
      onFinish={finish}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
      onToggleSound={vi.fn()}
    />,
  );
  click("答案日");
  click("继续");
  expect(
    screen.getByRole("group", { name: "等着浇水的汉字种子" }).textContent,
  ).toBe("日");
  click("浇浇水");
  expect(screen.queryByRole("button", { name: "浇浇水" })).toBeNull();
  click("听日的嫩芽");
  expect(screen.getByRole("status").textContent).toContain("声音关着");
  expect(answer).toHaveBeenCalledOnce();
  expect(finish).toHaveBeenCalledOnce();
});
