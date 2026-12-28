import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import App from "./App";
import { APP_STORAGE_KEY } from "./domain/store";
import {
  createSnapshot as blankSnapshot,
  type AppSnapshot,
} from "./domain/storage";
import { dayKey, markKnown, record } from "./domain/scheduler";
import { characters } from "./data/content";

vi.mock("./media/audioEngine", () => ({
  playSequence: vi.fn(async () => true),
  currentPlayback: () => 0,
  audioTimeoutMs: 8000,
  observePlayback: () => () => {},
  audiblePlayback: () => null,
  speechBusy: () => false,
  feedback: vi.fn(),
  speakWord: vi.fn(async () => true),
  speakCharacter: vi.fn(async () => true),
  speakGuide: vi.fn(async () => true),
  speakStory: vi.fn(async () => true),
  speakExploration: vi.fn(async () => true),
  stopAudio: vi.fn(),
}));
function createSnapshot() {
  const s = blankSnapshot();
  s.settings.setupDone = true;
  return s;
}
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(createSnapshot()));
  window.history.replaceState(null, "", "/");
  // jsdom 共享同一历史栈，异步回退会穿透到下一次挂载。真实回退由 family.smoke 验证。
  vi.spyOn(history, "back").mockImplementation(() => {});
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => cleanup());

function stored(): AppSnapshot {
  return JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!);
}

it.each(["home", "explore", "games", "garden"])(
  "从%s进入后需确认才回花园",
  async (source) => {
    window.history.replaceState(null, "", `/#${source}`);
    render(<App />);
    if (source === "home")
      fireEvent.click(screen.getByRole("button", { name: "认识日" }));
    else if (source === "explore") {
      fireEvent.click(
        await screen.findByRole(
          "button",
          { name: /去公园走走 看见自然里的汉字/ },
          { timeout: 3000 },
        ),
      );
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "开始玩",
        }),
      );
    } else if (source === "games")
      fireEvent.click(
        await screen.findByRole(
          "button",
          { name: "听声音，点字" },
          { timeout: 3000 },
        ),
      );
    else
      fireEvent.click(
        await screen.findByRole(
          "button",
          { name: "探索日" },
          { timeout: 3000 },
        ),
      );
    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: "返回花园" },
        { timeout: 3000 },
      ),
    );
    expect(
      screen.getByRole("dialog", { name: "要回花园休息了吗？" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "回花园" }));
    expect(screen.getByRole("button", { name: "认识日" })).toBeTruthy();
    expect(window.location.hash).toBe("#home");
  },
);

it("从首页完成一字学习后回首页，错误与辅助完成记录刷新后保留", async () => {
  const state = createSnapshot();
  state.settings.sound = false;
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(state));
  const app = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "认识日" }));
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  fireEvent.click(screen.getByRole("button", { name: "动手玩" }));
  fireEvent.click(screen.getByRole("button", { name: "这次先跳过" }));
  const wrong = screen
    .getAllByRole("button", { name: /^答案/ })
    .find((button) => button.getAttribute("aria-label") !== "答案日")!;
  fireEvent.click(wrong);
  fireEvent.click(screen.getByRole("button", { name: "答案日" }));
  await screen.findByRole("button", { name: "浇浇水" }, { timeout: 2000 });
  fireEvent.click(screen.getByRole("button", { name: "浇浇水" }));
  fireEvent.click(screen.getByRole("button", { name: "玩好了" }));
  expect(screen.getByRole("button", { name: "和小兔一起玩" })).toBeTruthy();
  await waitFor(() =>
    expect(stored().learning.progress.ri).toMatchObject({
      incorrectCount: 1,
      assistedCount: 1,
      independentCount: 0,
    }),
  );
  await waitFor(() => expect(stored().learning.sessions).toBe(1));
  const saved = localStorage.getItem(APP_STORAGE_KEY);
  app.unmount();
  render(<App />);
  expect(stored()).toEqual(JSON.parse(saved!));
});

it("家长设置自动保存，重新挂载后仍有效", async () => {
  const app = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "家长专区" }));
  const enter = screen.getByRole("button", { name: "进入家长专区" });
  expect((enter as HTMLButtonElement).disabled).toBe(true);
  answerParentQuestion();
  fireEvent.click(enter);
  fireEvent.click(
    await screen.findByRole("switch", { name: "播放普通话读音" }),
  );
  fireEvent.click(screen.getByRole("switch", { name: "显示拼音" }));
  fireEvent.click(screen.getByRole("button", { name: "20 分钟" }));
  fireEvent.click(screen.getByRole("button", { name: "设置好了，继续陪伴" }));
  await waitFor(() =>
    expect(stored().settings).toMatchObject({
      sound: false,
      pinyin: true,
      dailyLimitMinutes: 20,
    }),
  );
  app.unmount();
  render(<App />);
  expect(screen.queryByRole("button", { name: "开启声音" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "认识日" }));
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  expect(screen.getByText("rì")).toBeTruthy();
});

it("首次徽章入册，刷新后能查看获得原因且同一轮不误算重访", async () => {
  const initial = createSnapshot();
  initial.settings.sound = false;
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(initial));
  const app = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "认识日" }));
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  fireEvent.click(screen.getByRole("button", { name: "动手玩" }));
  fireEvent.click(screen.getByRole("button", { name: "这次先跳过" }));
  fireEvent.click(screen.getByRole("button", { name: "答案日" }));
  await screen.findByRole("button", { name: "浇浇水" }, { timeout: 2000 });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "玩好了" })).toBeTruthy();
  await waitFor(() =>
    expect(Object.keys(stored().learning.badges)).toEqual(["learn"]),
  );
  const saved = stored().learning;
  expect(saved.sessions).toBe(1);
  const earned = screen.getByRole("button", { name: "查看小小探索家" });
  fireEvent.click(earned);
  expect(screen.getByRole("dialog").textContent).not.toContain("认真看");
  fireEvent.click(screen.getByRole("button", { name: "看好啦" }));
  fireEvent.click(screen.getByRole("button", { name: "浇浇水" }));
  fireEvent.click(screen.getByRole("button", { name: "玩好了" }));
  app.unmount();
  window.history.replaceState(null, "", "/#garden");
  render(<App />);
  expect(screen.queryByRole("region", { name: "我的小徽章" })).toBeNull();
  openParents();
  fireEvent.click(await screen.findByText("查看全部成长记录"));
  const collection = await screen.findByRole("region", { name: "我的小徽章" });
  const badge = within(collection).getByRole("button", {
    name: "查看小小探索家",
  });
  badge.focus();
  fireEvent.click(badge);
  const dialog = within(screen.getByRole("dialog", { name: "我的小徽章" }));
  expect(dialog.queryByText("完成一轮看图认字。")).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "翻看徽章" }));
  expect(dialog.getByText("完成一轮看图认字。")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "看好啦" }));
  expect(document.activeElement).toBe(badge);
  expect(stored().learning.badges).toEqual(saved.badges);
});

it("已收藏的玩法再次完成不自动弹窗，首次日期保持不变", async () => {
  const state = createSnapshot();
  state.learning = record(state.learning, "ri", "independent", Date.now());
  state.settings.sound = false;
  state.learning.badges = {
    learn: { earnedAt: 2000 },
    revisit: { earnedAt: 3000 },
  };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(state));
  window.history.replaceState(null, "", "/#garden");
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "探索日" }, { timeout: 3000 }),
  );
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  fireEvent.click(screen.getByRole("button", { name: "动手玩" }));
  fireEvent.click(screen.getByRole("button", { name: "这次先跳过" }));
  fireEvent.click(screen.getByRole("button", { name: "答案日" }));
  await screen.findByRole("button", { name: "浇浇水" }, { timeout: 2000 });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: "查看小小探索家" })).toBeNull();
  expect(
    screen.getByRole("group", { name: "等着浇水的汉字种子" }),
  ).toBeTruthy();
  await waitFor(() => expect(stored().learning.sessions).toBe(1));
  expect(stored().learning.badges).toEqual(state.learning.badges);
});

it("尝试徽章在中途休息后也保留，不要求完成整轮", async () => {
  const state = createSnapshot();
  state.settings.sound = false;
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(state));
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "认识日" }));
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  fireEvent.click(screen.getByRole("button", { name: "动手玩" }));
  fireEvent.click(screen.getByRole("button", { name: "这次先跳过" }));
  const wrong = screen
    .getAllByRole("button", { name: /^答案/ })
    .find((b) => b.getAttribute("aria-label") !== "答案日")!;
  fireEvent.click(wrong);
  expect(wrong.hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "答案日" }));
  fireEvent.click(screen.getByRole("button", { name: "返回花园" }));
  fireEvent.click(screen.getByRole("button", { name: "回花园" }));
  openParents();
  fireEvent.click(await screen.findByText("查看全部成长记录"));
  expect(
    await screen.findByRole(
      "button",
      { name: "查看勇敢尝试" },
      { timeout: 3000 },
    ),
  ).toBeTruthy();
  await waitFor(() =>
    expect(Object.keys(stored().learning.badges)).toEqual(["trying"]),
  );
  expect(stored().learning.sessions).toBe(0);
});

it("搜索不匹配时提供恢复入口", async () => {
  render(<App />);
  openParents();
  fireEvent.click(await screen.findByRole("button", { name: "管理汉字" }));
  fireEvent.change(await screen.findByLabelText("管理搜索"), {
    target: { value: "不存在" },
  });
  expect(screen.getByText("没有符合条件的字，试试其他筛选条件。")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "查看现有汉字" }));
  expect(
    await screen.findByRole("button", { name: "选择日" }, { timeout: 3000 }),
  ).toBeTruthy();
});

it("可以通过新增的词语朋友找到汉字并进入学习", async () => {
  render(<App />);
  openParents();
  fireEvent.click(await screen.findByRole("button", { name: "管理汉字" }));
  fireEvent.change(await screen.findByLabelText("管理搜索"), {
    target: { value: "积木" },
  });
  fireEvent.click(screen.getByRole("button", { name: "选择木" }));
  fireEvent.click(screen.getByRole("button", { name: "一起学" }));
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  expect(screen.getByText("你好，木！")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "词语朋友" })).toBeTruthy();
});

it("存储被禁止时仍能学习并明确提示不保存", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  render(<App />);
  expect(screen.getByText(/浏览器暂时无法保存进度/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "和小兔一起玩" }));
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  expect(screen.getByText("你好，日！")).toBeTruthy();
});

it("键盘跳到主要内容时保留正在进行的活动，并正确移动焦点", async () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "和小兔一起玩" }));
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  fireEvent.click(screen.getByRole("link", { name: "跳到主要内容" }));
  expect(document.activeElement?.id).toBe("main-content");
  expect(window.location.hash).toBe("");
  expect(screen.getByText("你好，日！")).toBeTruthy();
});

it("家长已标记公园主题，首页继续推荐其他主题的新字", async () => {
  const state = createSnapshot();
  state.learning = markKnown(
    state.learning,
    characters.filter((c) => c.theme === "park").map((c) => c.id),
    true,
  );
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(state));
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "和小兔一起玩" }));
  const heading = await screen.findByRole("heading", { name: /^你好，.！$/ });
  expect(
    characters.find((c) => c.char === heading.textContent![3])?.theme,
  ).not.toBe("park");
});

it("旧键保留原样，首页只使用 v3 推荐", () => {
  const old = "little-hanzi-garden:app:v2";
  localStorage.setItem(old, "old data");
  render(<App />);
  expect(
    screen.getAllByRole("button", { name: /^认识.$/ }).map((b) => b.ariaLabel),
  ).toEqual(["认识日", "认识水"]);
  expect(stored().version).toBe(3);
  expect(localStorage.getItem(old)).toBe("old data");
});

it("可以从300字中按主题查找，并搜索新增字", async () => {
  render(<App />);
  openParents();
  fireEvent.click(await screen.findByRole("button", { name: "管理汉字" }));
  expect(await screen.findAllByRole("button", { name: /^选择./ })).toHaveLength(
    300,
  );
  fireEvent.change(screen.getByLabelText("管理主题"), {
    target: { value: "numbers" },
  });
  expect(screen.getAllByRole("button", { name: /^选择./ })).toHaveLength(10);
  expect(screen.getByRole("button", { name: "选择十" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "选择日" })).toBeNull();
  fireEvent.change(await screen.findByLabelText("管理搜索"), {
    target: { value: "十" },
  });
  // 新增词语“二十”也能通过“十”找到，主题筛选仍然生效。
  expect(
    screen
      .getAllByRole("button", { name: /^选择./ })
      .map((button) => button.getAttribute("aria-label")),
  ).toEqual(["选择二", "选择十"]);
  fireEvent.change(await screen.findByLabelText("管理搜索"), {
    target: { value: "" },
  });
  fireEvent.change(screen.getByLabelText("管理主题"), {
    target: { value: "animals" },
  });
  expect(screen.getAllByRole("button", { name: /^选择./ })).toHaveLength(30);
  fireEvent.change(await screen.findByLabelText("管理搜索"), {
    target: { value: "大象" },
  });
  fireEvent.click(screen.getByRole("button", { name: "选择象" }));
  fireEvent.click(screen.getByRole("button", { name: "一起学" }));
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  expect(screen.getByText("你好，象！")).toBeTruthy();
  expect(screen.getByRole("button", { name: "听象的读音" })).toBeTruthy();
});

it("新增数字主题可玩听音，抽象主题不强行参与图片配对", async () => {
  window.history.replaceState(null, "", "/#games");
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "一起数一数" }));
  expect(
    (
      screen.getByRole("button", {
        name: "这个主题用听音练习",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(
    await screen.findByRole(
      "button",
      { name: "听声音，点字" },
      { timeout: 3000 },
    ),
  );
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  expect(screen.getByRole("button", { name: "答案一" })).toBeTruthy();
});

function answerParentQuestion() {
  const input = screen.getByRole("textbox", { name: /请计算/ });
  const [, a, op, b] = document
    .querySelector('label[for="parent-code"]')!
    .textContent!.match(/(\d{2})\s*([+−])\s*(\d{2})/)!;
  fireEvent.change(input, {
    target: {
      value: String(op === "+" ? Number(a) + Number(b) : Number(a) - Number(b)),
    },
  });
}

it("家长门不展示答案，旧口令不能进入，答错后清空并换题", async () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "家长专区" }));
  const dialog = screen.getByRole("dialog");
  expect(dialog.textContent).not.toContain("286");
  const question = dialog.querySelector("label")!.textContent;
  const input = screen.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "286" } });
  fireEvent.click(screen.getByRole("button", { name: "进入家长专区" }));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(input.value).toBe("");
  expect(dialog.querySelector("label")!.textContent).not.toEqual(question);
  answerParentQuestion();
  fireEvent.click(screen.getByRole("button", { name: "进入家长专区" }));
  expect(
    await screen.findByRole("dialog", { name: "家长工作台" }),
  ).toBeTruthy();
});

function openParents() {
  fireEvent.click(screen.getByRole("button", { name: "家长专区" }));
  answerParentQuestion();
  fireEvent.click(screen.getByRole("button", { name: "进入家长专区" }));
}

it("在家长工作台按主题批量跳过与恢复，导入损坏备份不会重置学习记录", async () => {
  render(<App />);
  openParents();
  await screen.findByRole("dialog", { name: "家长工作台" });
  fireEvent.click(screen.getByRole("button", { name: "管理汉字" }));
  fireEvent.change(screen.getByLabelText("管理主题"), {
    target: { value: "numbers" },
  });
  fireEvent.click(screen.getByRole("button", { name: /全选当前/ }));
  fireEvent.click(screen.getByRole("button", { name: "标为已认识" }));
  await waitFor(() => expect(stored().learning.parentKnown).toHaveLength(10));
  expect(stored().learning.progress).toEqual({});
  fireEvent.click(screen.getByRole("button", { name: "选择一" }));
  fireEvent.click(screen.getByRole("button", { name: "恢复推荐" }));
  await waitFor(() => expect(stored().learning.parentKnown).toHaveLength(9));
  expect(stored().learning.progress.yi).toBeUndefined();
  fireEvent.click(screen.getByRole("button", { name: "本机备份" }));
  const file = new File(["{}"], "invalid.json", { type: "application/json" });
  fireEvent.change(screen.getByLabelText("选择备份文件"), {
    target: { files: [file] },
  });
  expect(await screen.findByText(/无法读取这份备份/)).toBeTruthy();
  expect(stored().learning.parentKnown).toHaveLength(9);
});
it("家长限制今日新字、关闭描红与音效并调整题目选项后立即生效", async () => {
  render(<App />);
  openParents();
  await screen.findByRole("dialog", { name: "家长工作台" });
  fireEvent.click(screen.getByRole("button", { name: "稳步认字" }));
  fireEvent.click(screen.getByRole("switch", { name: "萤火虫描红" }));
  for (const name of ["萤火虫描红", "互动音效"])
    fireEvent.click(screen.getByRole("switch", { name }));
  fireEvent.click(screen.getByRole("button", { name: "1 个" }));
  fireEvent.click(screen.getByRole("button", { name: "4 选 1" }));
  fireEvent.click(screen.getByRole("button", { name: "设置好了，继续陪伴" }));
  expect(screen.getAllByRole("button", { name: /^认识.$/ })).toHaveLength(1);
  await waitFor(() =>
    expect(stored().settings).toMatchObject({
      quizChoices: 4,
      dailyNewLimit: 1,
      enableSfx: false,
      enableStroke: false,
    }),
  );
});

it("图鉴以主题贴纸翻页，点开日字后可以听字形故事", async () => {
  window.history.replaceState(null, "", "/#garden");
  render(<App />);
  await screen.findByRole("button", { name: "探索日" });
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(
    screen.getAllByRole("button", { name: /^探索./ }).length,
  ).toBeLessThanOrEqual(10);
  fireEvent.click(screen.getByRole("button", { name: "下一页贴纸" }));
  expect(screen.queryByRole("button", { name: "探索日" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "上一页贴纸" }));
  fireEvent.click(screen.getByRole("button", { name: "探索日" }));
  fireEvent.click(await screen.findByRole("button", { name: "变一变" }));
  expect(await screen.findByRole("slider")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(screen.getByText("你好，日！")).toBeTruthy();
});

it("家长能隐藏跟读入口，孩子依然可以听字和正常学习", async () => {
  const app = render(<App />);
  openParents();
  const toggle = await screen.findByRole("switch", { name: "开口跟读" });
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("button", { name: "设置好了，继续陪伴" }));
  app.unmount();
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "认识日" }));
  expect(
    await screen.findByRole("button", { name: "听日的读音" }),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "开口跟读" })).toBeNull();
  expect(screen.getByRole("button", { name: "动手玩" })).toBeTruthy();
});

it("配对通过统一学习页，图示重试只记一次错误、成功记作辅助", async () => {
  window.history.replaceState(null, "", "/#games");
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "给字找图片" }));
  fireEvent.click(await screen.findByRole("button", { name: "选择汉字日" }));
  const wrong = screen
    .getAllByRole("button", { name: /^配对图片/ })
    .find((b) => b.ariaLabel !== "配对图片日出")!;
  fireEvent.click(wrong);
  fireEvent.click(wrong);
  fireEvent.click(screen.getByRole("button", { name: "配对图片日出" }));
  await waitFor(() =>
    expect(stored().learning.progress.ri).toMatchObject({
      incorrectCount: 1,
      assistedCount: 1,
      independentCount: 0,
    }),
  );
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
    "2",
  );
});

it("从第六个字领取小花胸针，重载时保留穿戴状态", async () => {
  const v = createSnapshot();
  const { course } = await import("./domain/curriculum");
  for (const c of course.slice(0, 6))
    v.learning = record(v.learning, c.id, "assisted", 1);
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(v));
  const app = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "小兔衣橱" }));
  fireEvent.click(screen.getByRole("button", { name: "颈饰" }));
  fireEvent.click(screen.getByRole("button", { name: "戴上小花胸针" }));
  app.unmount();
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "小兔衣橱" }));
  fireEvent.click(screen.getByRole("button", { name: "颈饰" }));
  expect(screen.getByRole("button", { name: "收起小花胸针" })).toBeTruthy();
  expect(
    document.querySelector(".garden-bunny [data-accessory=flower]"),
  ).toBeTruthy();
});
it("复习苹果只带入到期字，不会引入新字", async () => {
  const v = createSnapshot();
  v.learning = record(v.learning, "ri", "assisted", 1);
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(v));
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "帮小兔摘苹果" }));
  expect(await screen.findByRole("button", { name: "答案日" })).toBeTruthy();
  expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe(
    "1",
  );
});
it("主导航保留四个世界，探险地图定位当前站，后续站点只展示预告", async () => {
  render(<App />);
  const nav = within(screen.getByRole("navigation", { name: "主导航" }));
  expect(nav.getAllByRole("button")).toHaveLength(4);
  fireEvent.click(nav.getByRole("button", { name: "探险地图" }));
  const station = await screen.findByRole("button", {
    name: /第 1 站.*日 水 山/,
  });
  expect(
    (
      screen.getByRole("button", {
        name: /第 2 站.*下 大 上/,
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(station);
  expect(await screen.findByText("你好，日！")).toBeTruthy();
});

it("家长可以按级别筛选并核对单字练习轨迹", async () => {
  const v = createSnapshot();
  v.learning = record(v.learning, "ri", "incorrect", 123, {
    chosenId: "mu-eye",
  });
  v.learning = record(v.learning, "ri", "assisted", 234);
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(v));
  render(<App />);
  openParents();
  fireEvent.click(await screen.findByRole("button", { name: "管理汉字" }));
  fireEvent.change(screen.getByLabelText("课程级别"), {
    target: { value: "1" },
  });
  expect(screen.getByRole("button", { name: "全选当前 40 字" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "选择日" }));
  const detail = screen.getByRole("region", { name: "日的学习轨迹" });
  expect(within(detail).getByText(/误选了目/)).toBeTruthy();
  expect(within(detail).getByText(/辅助完成/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "打印选中字卡" })).toBeTruthy();
});
it("徽章支持键盘翻面查看日期", async () => {
  const v = createSnapshot();
  v.learning.badges.reader = { earnedAt: 1000 };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(v));
  window.history.replaceState(null, "", "/#garden");
  render(<App />);
  openParents();
  fireEvent.click(await screen.findByText("查看全部成长记录"));
  fireEvent.click(await screen.findByRole("button", { name: "查看故事读者" }));
  const flip = screen.getByRole("button", { name: "翻看徽章" });
  fireEvent.click(flip);
  expect(flip.getAttribute("aria-pressed")).toBe("true");
});

it("点 L1 主卡大字读音，魔法棒打开变形并能直接回到字卡", async () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "认识日" }));
  const word = await screen.findByRole("button", { name: "听日的读音" });
  fireEvent.click(word.querySelector("strong")!);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "变一变" }));
  expect(screen.getByRole("dialog", { name: "日的变形故事" })).toBeTruthy();
  fireEvent.change(screen.getByRole("slider"), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "回到字卡" }));
  expect(screen.getByRole("button", { name: "听日的读音" })).toBeTruthy();
});

it("未解锁的衣服可试穿，关闭后回到原样", () => {
  render(<App />);
  const tap = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  tap("小兔衣橱");
  tap("试戴小草帽");
  expect(document.querySelector("dialog [data-accessory=straw]")).toBeTruthy();
  expect(screen.getByText(/再走 5 站/)).toBeTruthy();
  tap("关闭");
  expect(document.querySelector("[data-accessory=straw]")).toBeNull();
  expect(stored().wardrobe.equipped).toEqual({});
});

it("读完绘本立即入册并显示盖章反馈，直接退出和重载不重放", async () => {
  const initial = createSnapshot();
  initial.settings.sound = false;
  initial.books.sun = { unlockedAt: 100, page: 3, readCount: 0 };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(initial));
  window.history.replaceState(null, "", "/#books");
  const view = render(<App />);
  const tap = async (name: string) =>
    fireEvent.click(await screen.findByRole("button", { name }));
  await tap("月亮下水了，接着读");
  await tap("退出绘本");
  await tap("回花园");
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "主导航" })).getByText(
      "绘本屋",
    ),
  );
  expect(
    await screen.findByRole("heading", { name: "绘本小书屋" }),
  ).toBeTruthy();
  expect(screen.queryByText(/已盖进探险护照/)).toBeNull();
  await tap("月亮下水了，接着读");
  await tap("读完啦");
  expect(await screen.findByText(/月亮下水了.*已盖进探险护照/)).toBeTruthy();
  await waitFor(() => expect(stored().stamps["book-sun"]).toBeGreaterThan(0));
  expect(stored().books.sun.readCount).toBe(1);
  view.unmount();
  render(<App />);
  expect(
    await screen.findByRole("button", { name: "月亮下水了，再读一次" }),
  ).toBeTruthy();
  expect(screen.queryByText(/已盖进探险护照/)).toBeNull();
});

it("新档直接进入轻松启蒙和点亮，刷新保留两字节奏且儿童侧没有静音开关", () => {
  localStorage.clear();
  const app = render(<App />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(stored().settings).toMatchObject({
    pace: "gentle",
    setupDone: true,
    enableMicrophone: false,
  });
  expect(screen.getAllByRole("button", { name: /^认识.$/ })).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "关闭声音" })).toBeNull();
  app.unmount();
  render(<App />);
  expect(screen.queryByRole("button", { name: "进入花园" })).toBeNull();
  expect(stored().settings.enableStroke).toBe(false);
});
it("到时后手动深链也不能绕过，家长能再开放一轮", async () => {
  const s = createSnapshot();
  s.settings.setupDone = true;
  s.learning.days[dayKey(Date.now())] = {
    sessions: 1,
    ids: ["ri"],
    seconds: 900,
  };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(s));
  history.replaceState(null, "", "#games");
  render(<App />);
  expect(screen.getByRole("button", { name: "小兔睡着了" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "去公园种花" })).toBeNull();
  openParents();
  fireEvent.click(await screen.findByRole("button", { name: "再玩一轮" }));
  fireEvent.click(screen.getByRole("button", { name: "认识日" }));
  fireEvent.click(await screen.findByRole("button", { name: "返回花园" }));
  fireEvent.click(screen.getByRole("button", { name: "回花园" }));
  expect(screen.getByRole("button", { name: "小兔睡着了" })).toBeTruthy();
});

it("在家长门内添加和切换宝贝，各自保留设置与进度，刷新恢复最近档案", async () => {
  const first = createSnapshot();
  first.learning = record(first.learning, "ri", "independent");
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(first));
  const app = render(<App />);
  openParents();
  fireEvent.click(await screen.findByRole("switch", { name: "显示拼音" }));
  fireEvent.click(screen.getByRole("button", { name: /添加宝贝/ }));
  fireEvent.change(screen.getByLabelText("宝贝昵称"), {
    target: { value: "朵朵" },
  });
  fireEvent.click(screen.getByRole("button", { name: "保存档案" }));
  await screen.findByRole("button", { name: "和小兔一起玩" });
  expect(await screen.findByLabelText("当前档案：朵朵")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "听日的嫩芽" })).toBeNull();
  expect(stored().settings.pinyin).toBe(true);
  app.unmount();
  render(<App />);
  openParents();
  const toggle = await screen.findByRole("switch", { name: "显示拼音" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(screen.getByText(/朵朵 · 编辑/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /🐰 宝贝/ }));
  expect(
    await screen.findByRole("button", { name: "听日的嫩芽" }),
  ).toBeTruthy();
  expect(stored().learning.progress.ri.independentCount).toBe(1);
});

it("七日混淆可以直接对比，查看后保留累计次数", async () => {
  const first = createSnapshot();
  first.settings.sound = false;
  first.learning = record(first.learning, "ri", "incorrect", Date.now(), {
    chosenId: "mu-eye",
  });
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(first));
  render(<App />);
  openParents();
  fireEvent.click(
    await screen.findByRole("button", { name: "带 TA 对比玩一次" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "继续" }));
  await waitFor(() =>
    expect(stored().learning.reviewedConfusions?.ri?.["mu-eye"]).toBe(1),
  );
  expect(stored().learning.confusions.ri["mu-eye"]).toBe(1);
});

it("首页整轮在答对动画中退出可续同一道题，关声也不丢辅助标记，最后一题立即结算", async () => {
  const tap = async (name: string) =>
    fireEvent.click(await screen.findByRole("button", { name }));
  let view = render(<App />);
  await tap("和小兔一起玩");
  for (let i = 0; i < 2; i++) {
    await tap("动手玩");
    await tap("这次先跳过");
  }
  const planned = stored().daily!.round!.steps;
  await waitFor(() =>
    expect(screen.getByLabelText("答案日").hasAttribute("disabled")).toBe(
      false,
    ),
  );
  await tap("答案日");
  expect(stored().daily?.round?.index).toBe(5);
  await tap("暂停");
  await tap("回花园");
  await tap("继续玩");
  expect(stored().daily?.round?.steps).toEqual(planned);
  await tap("看看图片提示");
  await tap("收起图片提示");
  view.unmount();
  view = render(<App />);
  await tap("继续玩");
  expect(
    (await screen.findByRole("progressbar")).getAttribute("aria-valuenow"),
  ).toBe("6");
  await waitFor(() =>
    expect(screen.getByLabelText("答案水").hasAttribute("disabled")).toBe(
      false,
    ),
  );
  await tap("答案水");
  expect(stored().daily?.done).toEqual(["ri", "shui"]);
  expect(stored().learning.sessions).toBe(1);
  view.unmount();
  render(<App />);
  expect(await screen.findByText("今日小任务完成啦")).toBeTruthy();
  expect(stored().learning.progress.ri.independentCount).toBe(1);
  expect(stored().learning.progress.shui.assistedCount).toBe(1);
  expect(stored().learning.sessions).toBe(1);
  expect(stored().learning.badges.revisit).toBeUndefined();
  openParents();
  expect(await screen.findByText(/「水」看过图片提示后选对了/)).toBeTruthy();
});

it("未完成的推荐轮不能绕过家长时限，单次加时能续玩，退出后恢复休息", async () => {
  const view = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "和小兔一起玩" }));
  fireEvent.click(await screen.findByRole("button", { name: "动手玩" }));
  view.unmount();
  const s = stored();
  s.learning.days[dayKey(Date.now())] = { sessions: 0, ids: [], seconds: 900 };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(s));
  render(<App />);
  expect(screen.queryByRole("button", { name: "继续玩" })).toBeNull();
  expect(screen.getByRole("button", { name: "小兔睡着了" })).toBeTruthy();
  openParents();
  fireEvent.click(await screen.findByRole("button", { name: "再玩一轮" }));
  fireEvent.click(await screen.findByRole("button", { name: "继续玩" }));
  expect(
    await screen.findByRole("button", { name: "这次先跳过" }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "暂停" }));
  fireEvent.click(screen.getByRole("button", { name: "回花园" }));
  expect(screen.getByRole("button", { name: "小兔睡着了" })).toBeTruthy();
});
