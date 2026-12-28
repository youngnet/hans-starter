import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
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
const tracks: { onended?: () => void }[] = [];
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
        tracks.push(this);
        this.src = src.split("?")[0];
        files.push(this.src);
      }
      play = play;
      ended = true;
      onended?: () => void;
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
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  files.length = 0;
  stopped.length = 0;
  tracks.length = 0;
});

it.each(["independent", "assisted", "incorrect", "exposure"] as const)(
  "嫩芽上次为 %s 时按表现讲解，动手和听音都保留",
  async (last) => {
    vi.useFakeTimers();
    const learning = record(createSnapshot().learning, "ri", last);
    render(
      <SessionRunner
        items={[ri]}
        settings={settings}
        learning={learning}
        onRecord={vi.fn()}
        onStrokeComplete={vi.fn()}
        onEarnBadge={vi.fn()}
        onFinish={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe(
      "3",
    );
    if (last === "independent") {
      expect(files).toHaveLength(0);
      click("听日的读音");
    }
    const full = last === "incorrect" || last === "exposure";
    expect(files).toEqual([full ? "/audio/stories/ri.m4a" : "/audio/ri.m4a"]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      tracks[0].onended?.();
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(files).toHaveLength(1);
    click("听图画和解释");
    expect(files.at(-1)).toBe("/audio/stories/ri.m4a");
    click("动手玩");
    click("这次先跳过");
    expect(button("答案日")).toBeTruthy();
  },
);

it("自动讲字可被手动点读打断，单字即练，暂停确认后保留当前步骤", () => {
  const record = vi.fn();
  render(
    <SessionRunner
      items={[ri, shan]}
      settings={settings}
      learning={createSnapshot().learning}
      onRecord={record}
      onStrokeComplete={vi.fn()}
      onFinish={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
    />,
  );
  expect(files).toEqual(["/audio/stories/ri.m4a"]);
  click("听日历");
  expect(files.at(-1)).toBe("/audio/words/ri-1.m4a");
  click("动手玩");
  expect(files.at(-1)).toBe("/audio/guides/light.m4a");
  click("返回花园");
  click("继续玩");
  click("这次先跳过");
  expect(screen.getByText("你好，山！")).toBeTruthy();
  expect(record.mock.calls).toEqual([["ri", "exposure"]]);
  expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe(
    "6",
  );
});

it("二次误选排除错误项并提示答案，同一题只记一次误选", async () => {
  vi.useFakeTimers();
  render(
    <AudioQuiz
      {...shared}
      settings={{ ...settings, pace: "steady", quizChoices: 4 }}
      stage="bud"
    />,
  );
  const wrong = screen
    .getAllByRole("button", { name: /^答案/ })
    .filter((b) => b.ariaLabel !== "答案日");
  fireEvent.click(wrong[0]);
  expect(wrong[0].hasAttribute("disabled")).toBe(true);
  expect(files.at(-1)).toBe("/audio/guides/retry.m4a");
  expect(button("答案日").className).not.toContain("suggested");
  expect(wrong[1].hasAttribute("disabled")).toBe(true);
  await act(async () => {
    tracks.at(-1)!.onended!();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(files.at(-1)).toBe("/audio/ri.m4a");
  fireEvent.click(wrong[1]);
  expect(screen.getByText(ri.word)).toBeTruthy();
  expect(button("答案日").className).toContain("suggested");
  await act(async () => {
    tracks.at(-1)!.onended!();
    await vi.advanceTimersByTimeAsync(100);
  });
  click("答案日");
  expect(shared.onAnswer.mock.calls.map((call) => call[0])).toEqual([
    "incorrect",
    "assisted",
  ]);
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
it("例句所有同字均遮住，重播前防抢答，补全后再朗读", async () => {
  render(
    <SentenceFill {...shared} item={{ ...ri, sentence: "日日看日出。" }} />,
  );
  expect(screen.getAllByLabelText("空格")).toHaveLength(3);
  const wrong = screen
    .getAllByRole("button", { name: /^填入/ })
    .find((b) => b.ariaLabel !== "填入日")!;
  fireEvent.click(wrong);
  fireEvent.click(wrong);
  expect(button("填入日").hasAttribute("disabled")).toBe(true);
  tracks.at(-1)!.onended!();
  await waitFor(() =>
    expect(button("填入日").hasAttribute("disabled")).toBe(false),
  );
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

it("重听玩法会接着播题，旧请求返回不能提前解锁", async () => {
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
    />,
  );
  click("听题目");
  click("听怎么玩");
  expect(files.at(-1)).toBe("/audio/guides/listen.m4a");
  start();
  await new Promise((resolve) => setTimeout(resolve, 0));
  click("答案日");
  expect(record).not.toHaveBeenCalled();
  tracks.at(-1)!.onended!();
  await waitFor(() =>
    expect(button("答案日").hasAttribute("disabled")).toBe(false),
  );
  click("答案日");
  expect(record.mock.calls[0][1]).toBe("independent");
});

it("自动播题一直未启动时仍可陪读完成，迟到的播放不会变成独立答对", async () => {
  vi.useFakeTimers();
  let release!: () => void;
  play.mockImplementationOnce(
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
  );
  render(<AudioQuiz {...shared} autoPrompt stage="seed" />);
  expect(button("答案日").hasAttribute("disabled")).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(8500));
  expect(screen.getByText(/暂时无法播放/)).toBeTruthy();
  await act(async () => release());
  click("答案日");
  expect(shared.onAnswer.mock.calls[0][0]).toBe("assisted");
});

it("填空后的自动朗读不授予主动听读徽章", async () => {
  render(<SentenceFill {...shared} />);
  click("填入日");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(shared.onEffort).not.toHaveBeenCalled();
});

it("结算时上题卸载不会切断小兔的结束语", async () => {
  render(
    <SessionRunner
      mode="listen"
      items={[ri]}
      settings={{ ...settings, heardGuides: ["listen"] }}
      learning={createSnapshot().learning}
      onRecord={vi.fn()}
      onStrokeComplete={vi.fn()}
      onFinish={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect(button("答案日").hasAttribute("disabled")).toBe(false),
  );
  click("答案日");
  await screen.findByRole("button", { name: "浇浇水" }, { timeout: 2000 });
  expect(files.at(-1)).toBe("/audio/guides/water.m4a");
  expect(stopped).not.toContain("/audio/guides/water.m4a");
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
      />,
    );
    click("变一变");
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "50" } });
    expect(files).toEqual(
      sound ? ["/audio/stories/ri.m4a", "/audio/guides/morph-ri.m4a"] : [],
    );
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

it("默认跟读听示范后无需授权，读好了或跳过均能回字卡，跟读不计答题", async () => {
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
      />,
    );
    click("开口跟读");
    expect(files.at(-1)).toBe("/audio/hua.m4a");
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "检测音量" })).toBeNull();
    act(() => tracks.at(-1)!.onended!());
    expect(screen.getByText(/轮到你啦/)).toBeTruthy();
    click("读好了");
    expect(button("听花的读音")).toBeTruthy();
    expect(record).not.toHaveBeenCalled();
    click("开口跟读");
    click("这次跳过");
    expect(getUserMedia).not.toHaveBeenCalled();
    click("动手玩");
    click("部件化");
    click("继续");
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
    />,
  );
  const step = () =>
    screen.getByRole("progressbar").getAttribute("aria-valuenow");
  expect(step()).toBe("1");
  click("动手玩");
  click("这次先跳过");
  expect(step()).toBe("3");
  expect(files.at(-1)).toBe("/audio/guides/listen.m4a");
  expect(earn).not.toHaveBeenCalled();
  expect(button("答案日").hasAttribute("disabled")).toBe(true);
  click("答案日");
  expect(record.mock.calls).toEqual([["ri", "exposure"]]);
  tracks.at(-1)!.onended!();
  await waitFor(() =>
    expect(button("答案日").hasAttribute("disabled")).toBe(false),
  );
  click("答案日");
  expect(record.mock.calls.at(-1)?.[1]).toBe("independent");
  await screen.findByRole("button", { name: "浇浇水" }, { timeout: 2000 });
});

it("常规轮浇水后按真实阶段逐字点读，不额外结算或写入进度", async () => {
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
    />,
  );
  click("答案日");
  await screen.findByRole("button", { name: "浇浇水" }, { timeout: 2000 });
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

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const endClip = async () => {
  await act(async () => {
    tracks.at(-1)!.onended!();
  });
};

it("二选一首错后，重播结束停三秒就亮图、样字和光圈，不会替答或重复记错", async () => {
  vi.useFakeTimers();
  render(
    <AudioQuiz {...shared} autoPrompt stage="seed" choices={["ri", "shan"]} />,
  );
  await advance(0);
  click("答案山");
  expect(button("答案山").hasAttribute("disabled")).toBe(true);
  await endClip();
  await advance(100);
  await advance(4500);
  expect(screen.queryByLabelText("样字日")).toBeNull();
  await endClip();
  await advance(2999);
  expect(button("答案日").className).not.toContain("suggested");
  click("答案山");
  await advance(1);
  expect(screen.getByLabelText("样字日")).toBeTruthy();
  expect(button("答案日").className).toContain("suggested");
  await advance(18000);
  expect(shared.onSolved).not.toHaveBeenCalled();
  click("答案日");
  expect(shared.onAnswer.mock.calls.map(([answer]) => answer)).toEqual([
    "incorrect",
    "assisted",
  ]);
});

it("无误选时按 5、10、18 秒分级帮助，重播时间不扣，示范不提交答案", async () => {
  vi.useFakeTimers();
  render(<AudioQuiz {...shared} autoPrompt stage="seed" />);
  await advance(0);
  await endClip();
  const board = document.querySelector(".journey-options")!;
  await advance(4999);
  expect(board.getAttribute("data-help")).toBe("0");
  await advance(1);
  expect(board.getAttribute("data-help")).toBe("1");
  expect(document.querySelector(".suggested")).toBeNull();
  await advance(5000);
  expect(board.getAttribute("data-help")).toBe("2");
  expect(files.at(-1)).toBe("/audio/guides/listen.m4a");
  await advance(2000);
  await endClip();
  await advance(100);
  await endClip();
  await advance(7999);
  expect(screen.queryByLabelText("样字日")).toBeNull();
  await advance(1);
  expect(button("答案日").className).toContain("suggested");
  expect(shared.onAnswer).not.toHaveBeenCalled();
  const n = files.length;
  await advance(60000);
  expect(files.length).toBe(n);
  click("答案日");
  expect(shared.onAnswer.mock.calls[0][0]).toBe("assisted");
});

it.each([false, true])(
  "点小兔一次只重播，再点才会展示样字，二次求助 %s",
  async (again) => {
    vi.useFakeTimers();
    const ref = { current: null as (() => void) | null };
    render(<AudioQuiz {...shared} autoPrompt stage="seed" helpButton={ref} />);
    await advance(0);
    act(() => ref.current!());
    await endClip();
    await advance(100);
    expect(screen.queryByLabelText("样字日")).toBeNull();
    if (again) act(() => ref.current!());
    click("答案日");
    expect(shared.onAnswer.mock.calls[0][0]).toBe(
      again ? "assisted" : "independent",
    );
  },
);

it.each(["auto", "word", "pause", "silent", "error"])(
  "讲解自然结束后才衔接，点读、暂停与无声保留字卡 %s",
  async (mode) => {
    vi.useFakeTimers();
    const onRecord = vi.fn();
    if (mode === "error") play.mockRejectedValueOnce(new Error("missing"));
    render(
      <SessionRunner
        items={[ri]}
        learning={createSnapshot().learning}
        settings={{ ...settings, sound: mode !== "silent" }}
        onRecord={onRecord}
        onStrokeComplete={vi.fn()}
        onEarnBadge={vi.fn()}
        onExit={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    await advance(3500);
    expect(button("动手玩")).toBeTruthy();
    if (mode !== "silent" && mode !== "error") await endClip();
    await advance(1999);
    if (mode === "word") click("听日历");
    if (mode === "pause") click("暂停");
    expect(onRecord).not.toHaveBeenCalled();
    await advance(50);
    if (mode === "auto") {
      expect(button("这次先跳过")).toBeTruthy();
      expect(onRecord.mock.calls).toEqual([["ri", "exposure"]]);
    } else {
      await advance(5000);
      expect(onRecord).not.toHaveBeenCalled();
    }
  },
);

it("题音未启动时连续点两次小兔，立即释放选择，迟到的声音不恢复独立记录", async () => {
  vi.useFakeTimers();
  const ref = { current: null as (() => void) | null };
  const release: (() => void)[] = [];
  const pending = () =>
    new Promise<void>((resolve) => {
      release.push(resolve);
    });
  play.mockImplementationOnce(pending).mockImplementationOnce(pending);
  render(<AudioQuiz {...shared} autoPrompt stage="seed" helpButton={ref} />);
  expect(button("答案日").hasAttribute("disabled")).toBe(true);
  act(() => ref.current!());
  act(() => ref.current!());
  expect(button("答案日").hasAttribute("disabled")).toBe(false);
  expect(screen.getByLabelText("样字日")).toBeTruthy();
  await act(async () => release.forEach((done) => done()));
  await advance(10000);
  expect(shared.onAnswer).not.toHaveBeenCalled();
  click("答案日");
  expect(shared.onAnswer.mock.calls[0][0]).toBe("assisted");
});

it("题音已启动但中途停住也会显示样字，静止画面不自动作答", async () => {
  vi.useFakeTimers();
  render(<AudioQuiz {...shared} autoPrompt stage="seed" />);
  await advance(0);
  expect(button("答案日").hasAttribute("disabled")).toBe(false);
  await advance(8000);
  expect(screen.getByLabelText("样字日")).toBeTruthy();
  expect(shared.onAnswer).not.toHaveBeenCalled();
  click("答案日");
  expect(shared.onAnswer.mock.calls[0][0]).toBe("assisted");
});

it.each(["dialog", "background"])(
  "只累计可操作的前台时间，小兔不会在暂停或弹窗中插话 %s",
  async (mode) => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const overlay = document.createElement("dialog");
    document.body.append(overlay);
    const block = (value: boolean) =>
      act(() => {
        if (mode === "dialog") {
          if (value) overlay.showModal();
          else overlay.close();
          document.dispatchEvent(new Event("garden-dialog"));
        } else {
          hidden.mockReturnValue(value);
          document.dispatchEvent(new Event("visibilitychange"));
        }
      });
    try {
      render(<AudioQuiz {...shared} autoPrompt stage="seed" />);
      await advance(0);
      await endClip();
      const board = document.querySelector(".journey-options")!;
      await advance(4900);
      block(true);
      await advance(30000);
      expect(board.getAttribute("data-help")).toBe("0");
      expect(files).toHaveLength(1);
      block(false);
      await advance(100);
      expect(board.getAttribute("data-help")).toBe("1");
      expect(shared.onAnswer).not.toHaveBeenCalled();
    } finally {
      hidden.mockRestore();
      overlay.remove();
    }
  },
);

it("双胞胎字依次读完才点亮继续箭头，点读或求助都保留画面，离开时仍播放下一张字卡", async () => {
  vi.useFakeTimers();
  const left = ri,
    right = byId.get("mu-eye")!;
  render(
    <SessionRunner
      items={[shan]}
      compare={{ left, right }}
      learning={createSnapshot().learning}
      settings={{ ...settings, heardGuides: ["twins"] }}
      onRecord={vi.fn()}
      onStrokeComplete={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
      onFinish={vi.fn()}
    />,
  );
  await advance(0);
  expect(files.at(-1)).toBe("/audio/ri.m4a");
  await endClip();
  await advance(260);
  expect(files.at(-1)).toBe("/audio/mu-eye.m4a");
  expect(button("继续").className).not.toContain("rabbit-focus");
  await endClip();
  expect(button("继续").className).toContain("rabbit-focus");
  click("听日");
  await endClip();
  await advance(5500);
  click("听怎么玩");
  expect(files.at(-1)).toBe("/audio/guides/twins.m4a");
  expect(button("继续").className).toContain("rabbit-point");
  click("继续");
  expect(screen.getByText("你好，山！")).toBeTruthy();
  expect(files.at(-1)).toBe("/audio/stories/shan.m4a");
});

it("答对后主动点读会停在图画反馈，按箭头只前进一次", async () => {
  vi.useFakeTimers();
  const onRecord = vi.fn(),
    onFinish = vi.fn();
  render(
    <SessionRunner
      mode="listen"
      items={[ri, shan]}
      settings={{ ...settings, heardGuides: ["listen"] }}
      learning={createSnapshot().learning}
      onRecord={onRecord}
      onStrokeComplete={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
      onFinish={onFinish}
    />,
  );
  await advance(0);
  click("答案日");
  await advance(800);
  click("听题目");
  await advance(0);
  await endClip();
  await advance(4000);
  expect(screen.getByText("找到了，“日”！")).toBeTruthy();
  expect(button("继续")).toBeTruthy();
  click("继续");
  await advance(0);
  expect(files.at(-1)).toBe("/audio/shan.m4a");
  expect(onRecord).toHaveBeenCalledOnce();
  expect(onFinish).not.toHaveBeenCalled();
});

it("配对示范先指汉字，孩子点了以后继续指它的图，完成仍记辅助", async () => {
  vi.useFakeTimers();
  const onRecord = vi.fn();
  render(
    <SessionRunner
      mode="pair"
      items={[ri, shan]}
      settings={{ ...settings, sound: false }}
      learning={createSnapshot().learning}
      onRecord={onRecord}
      onStrokeComplete={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
      onFinish={vi.fn()}
    />,
  );
  click("听怎么玩");
  click("听怎么玩");
  expect(button("选择汉字日").className).toContain("rabbit-point");
  click("选择汉字日");
  expect(button("配对图片" + ri.word).className).toContain("rabbit-point");
  expect(onRecord).not.toHaveBeenCalled();
  click("配对图片" + ri.word);
  expect(onRecord).toHaveBeenCalledWith("ri", "assisted", expect.anything());
  expect(button("选择汉字山").className).not.toContain("rabbit-point");
  expect(button("选择汉字日").hasAttribute("disabled")).toBe(true);
});

it("按住拼字部件时不计入等待，也不会把求助后的操作算成熟练", async () => {
  vi.useFakeTimers();
  const practice = vi.fn(),
    solved = vi.fn();
  const ref = { current: null as (() => void) | null };
  render(
    <RadicalBuilder
      item={hua}
      settings={{ ...settings, sound: false }}
      effect={vi.fn()}
      helpButton={ref}
      onPractice={practice}
      onSolved={solved}
    />,
  );
  const part = button("部件化");
  part.setPointerCapture = vi.fn();
  function pointer(type: string) {
    const e = new MouseEvent(type, { bubbles: true, button: 0 });
    Object.defineProperties(e, {
      isPrimary: { value: true },
      pointerId: { value: 1 },
    });
    fireEvent(part, e);
  }
  pointer("pointerdown");
  await advance(21000);
  expect(
    document.querySelector(".radical-builder")?.getAttribute("data-help"),
  ).toBe("0");
  expect(practice).not.toHaveBeenCalled();
  pointer("pointercancel");
  act(() => ref.current!());
  act(() => ref.current!());
  expect(part.className).toContain("suggested");
  pointer("pointerdown");
  pointer("pointerup");
  fireEvent.click(part);
  expect(solved).toHaveBeenCalledOnce();
  expect(practice).not.toHaveBeenCalledWith(true);
});

it.each(["offline", "timeout"])(
  "笔画数据不可用时给出继续箭头，不自动跳过，也不记描红 %s",
  async (mode) => {
    vi.useFakeTimers();
    const onStrokeComplete = vi.fn(),
      onRecord = vi.fn();
    vi.stubGlobal("fetch", (_: string, { signal }: { signal: AbortSignal }) =>
      mode === "offline"
        ? Promise.reject(new Error("missing"))
        : new Promise((_, reject) =>
            signal.addEventListener("abort", () =>
              reject(new Error("timeout")),
            ),
          ),
    );
    render(
      <SessionRunner
        items={[ri]}
        settings={{ ...settings, enableStroke: true, sound: false }}
        learning={createSnapshot().learning}
        onRecord={onRecord}
        onStrokeComplete={onStrokeComplete}
        onEarnBadge={vi.fn()}
        onExit={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    click("动手玩");
    await advance(8000);
    expect(button("这次先跳过").className).toContain("rabbit-point");
    expect(screen.getByText("点箭头接着玩")).toBeTruthy();
    await advance(20000);
    expect(onStrokeComplete).not.toHaveBeenCalled();
    expect(onRecord.mock.calls).toEqual([["ri", "exposure"]]);
    click("这次先跳过");
    expect(screen.getByLabelText("样字日")).toBeTruthy();
    expect(onStrokeComplete).not.toHaveBeenCalled();
  },
);
it("描红改成点亮后，暂停再继续仍然给点亮的提示", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async () => ({
    ok: true,
    json: async () => ({
      strokes: ["M0 0L50 10"],
      medians: [
        [
          [0, 100],
          [50, 110],
        ],
      ],
    }),
  }));
  render(
    <SessionRunner
      items={[ri]}
      settings={{ ...settings, enableStroke: true }}
      learning={createSnapshot().learning}
      onRecord={vi.fn()}
      onStrokeComplete={vi.fn()}
      onEarnBadge={vi.fn()}
      onExit={vi.fn()}
      onFinish={vi.fn()}
    />,
  );
  click("动手玩");
  await advance(0);
  click("听怎么玩");
  click("改用点亮");
  expect(screen.getByText("点亮笔画")).toBeTruthy();
  click("暂停");
  click("继续玩");
  expect(files.at(-1)).toBe("/audio/guides/light.m4a");
  expect(button("点亮第1笔")).toBeTruthy();
});
