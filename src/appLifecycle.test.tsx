import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import App from "./App";
import { APP_STORAGE_KEY } from "./domain/store";
import { createSnapshot as blankSnapshot } from "./domain/storage";
import { dayKey, record } from "./domain/scheduler";
import { Dialog } from "./components/Dialog";

const native = vi.hoisted(() => ({
  listeners: new Map<
    string,
    (event: { canGoBack?: boolean; isActive?: boolean }) => void
  >(),
  minimizeApp: vi.fn(async () => {}),
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => true },
}));
vi.mock("@capacitor/app", () => ({
  App: {
    minimizeApp: native.minimizeApp,
    addListener: async (name: string, handle: () => void) => {
      native.listeners.set(name, handle);
      return {
        remove: async () => {
          if (native.listeners.get(name) === handle)
            native.listeners.delete(name);
        },
      };
    },
  },
}));
vi.mock("@capacitor/preferences", () => ({
  Preferences: { get: async () => ({ value: null }), set: async () => {} },
}));

const saved = () => JSON.parse(localStorage.getItem(APP_STORAGE_KEY)!);
const tap = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const back = (canGoBack = true) =>
  act(() => native.listeners.get("backButton")?.({ canGoBack }));

function createSnapshot() {
  const s = blankSnapshot();
  s.settings.setupDone = true;
  return s;
}
async function openSound() {
  tap("家长专区");
  const [a, sign, b] = document
    .querySelector('label[for="parent-code"] strong')!
    .textContent!.split(" ");
  fireEvent.change(document.getElementById("parent-code")!, {
    target: {
      value: String(
        sign === "+" ? Number(a) + Number(b) : Number(a) - Number(b),
      ),
    },
  });
  tap("进入家长专区");
  return screen.findByRole(
    "switch",
    { name: "播放普通话读音" },
    { timeout: 3000 },
  );
}
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(createSnapshot()));
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  window.history.replaceState(null, "", "/");
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(async () => {
  cleanup();
  await Promise.resolve();
  vi.useRealTimers();
});

it("短时间多次修改只写最后一份快照，上一份保留为备份", async () => {
  render(<App />);
  const toggle = await openSound();
  vi.useFakeTimers();
  const initial = localStorage.getItem(APP_STORAGE_KEY);
  const write = vi.spyOn(Storage.prototype, "setItem");
  fireEvent.click(toggle);
  act(() => vi.advanceTimersByTime(250));
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  act(() => vi.advanceTimersByTime(250));
  expect(write).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(250));
  expect(saved().settings.sound).toBe(false);
  expect(localStorage.getItem(APP_STORAGE_KEY + ":backup")).toBe(initial);
  expect(
    write.mock.calls.filter(([key]) => key === APP_STORAGE_KEY),
  ).toHaveLength(1);
});

it.each(["pause", "hidden", "pagehide", "unmount"])(
  "%s 在防抖期内立即保存",
  async (event) => {
    const view = render(<App />);
    const toggle = await openSound();
    fireEvent.click(toggle);
    expect(saved().settings.sound).toBe(true);
    if (event === "pause")
      act(() => native.listeners.get("pause")?.({ canGoBack: false }));
    if (event === "hidden") {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange"));
    }
    if (event === "pagehide") fireEvent(window, new Event("pagehide"));
    if (event === "unmount") view.unmount();
    expect(saved().settings.sound).toBe(false);
  },
);

it("Android 返回依次处理局部弹窗、家长门、学习页和历史，根页退入后台", async () => {
  const historyBack = vi.spyOn(history, "back").mockImplementation(() => {});
  const app = render(<App />);
  tap("小兔衣橱");
  back();
  expect(screen.queryByRole("dialog")).toBeNull();
  tap("家长专区");
  back();
  expect(screen.queryByRole("dialog")).toBeNull();
  tap("认识日");
  await screen.findByRole("button", { name: "返回花园" }, { timeout: 3000 });
  back();
  tap("回花园");
  expect(screen.getByRole("button", { name: "认识日" })).toBeTruthy();
  expect(window.location.hash).toBe("#home");
  expect(historyBack).not.toHaveBeenCalled();
  back(false);
  expect(native.minimizeApp).toHaveBeenCalledOnce();
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "主导航" })).getByText(
      "绘本屋",
    ),
  );
  back();
  expect(historyBack).toHaveBeenCalledOnce();
  app.unmount();
  await Promise.resolve();
  expect(native.listeners.has("backButton")).toBe(false);
  expect(native.listeners.has("pause")).toBe(false);
});

it("绘本返回书架时保留当前页，不跳过书架", async () => {
  const snap = createSnapshot();
  snap.settings.sound = false;
  snap.books.sun = { readCount: 0, unlockedAt: 1 };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snap));
  window.history.replaceState(null, "", "/#books");
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "月亮下水了，读故事" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "下一页" }));
  back();
  tap("回花园");
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "主导航" })).getByText(
      "绘本屋",
    ),
  );
  expect(
    await screen.findByRole("button", { name: "月亮下水了，接着读" }),
  ).toBeTruthy();
  expect(window.location.hash).toBe("#books");
});

it("打开弹窗的元素随页面卸载时，焦点回到主要内容", () => {
  const view = render(
    <>
      <div id="main-content" tabIndex={-1} />
      <button>打开</button>
    </>,
  );
  screen.getByText("打开").focus();
  view.rerender(
    <>
      <div id="main-content" tabIndex={-1} />
      <button>打开</button>
      <Dialog title="提示" onClose={() => {}}>
        内容
      </Dialog>
    </>,
  );
  view.rerender(
    <>
      <div id="main-content" tabIndex={-1} />
    </>,
  );
  expect(document.activeElement?.id).toBe("main-content");
});

it.each([
  { review: true, sound: true, expected: ["/audio/shan.m4a"] },
  { review: true, sound: false, expected: [] },
  { review: false, sound: true, expected: ["/audio/stories/ri.m4a"] },
])(
  "首页「和小兔一起玩」首字自动朗读（复习 $review，声音 $sound）",
  async ({ review, sound, expected }) => {
    const snap = createSnapshot();
    snap.settings.sound = sound;
    if (review) snap.learning = record(snap.learning, "shan", "independent", 1);
    localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snap));
    const played: string[] = [];
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(
      async function (this: HTMLMediaElement) {
        played.push(new URL(this.src).pathname);
      },
    );
    render(<App />);
    tap("和小兔一起玩");
    await screen.findByText(
      review ? "你好，山！" : "你好，日！",
      {},
      { timeout: 3000 },
    );
    expect(played).toEqual(expected);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  },
);

it("到达复习时间就展示苹果，无需等到次日或下次整分钟", () => {
  vi.useFakeTimers();
  const now = new Date(2026, 5, 3, 10).getTime();
  vi.setSystemTime(now);
  const snap = createSnapshot();
  snap.learning = record(
    snap.learning,
    "ri",
    "independent",
    now - 86400000 + 5000,
  );
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snap));
  render(<App />);
  expect(screen.queryByRole("button", { name: "帮小兔摘苹果" })).toBeNull();
  act(() => vi.advanceTimersByTime(5000));
  expect(screen.getByRole("button", { name: "帮小兔摘苹果" })).toBeTruthy();
});

it("StrictMode 重放挂载不会留下延迟写入覆盖其他页面刚保存的进度", async () => {
  vi.useFakeTimers();
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  const other = createSnapshot();
  other.settings.pinyin = true;
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(other));
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(saved().settings.pinyin).toBe(true);
});

it.each(["midnight", "visible"])("%s 刷新当天的新字名额", (mode) => {
  vi.useFakeTimers();
  const now = new Date(2026, 5, 3, 23, 59, 59).getTime();
  vi.setSystemTime(now);
  const snap = createSnapshot();
  snap.settings.dailyNewLimit = 1;
  snap.learning = record(snap.learning, "ri", "independent", now);
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snap));
  render(<App />);
  expect(screen.queryByRole("button", { name: "认识水" })).toBeNull();
  if (mode === "midnight") act(() => vi.advanceTimersByTime(1000));
  else {
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    vi.setSystemTime(now + 2000);
    visibility.mockReturnValue("visible");
    fireEvent(document, new Event("visibilitychange"));
  }
  expect(screen.getByRole("button", { name: "认识水" })).toBeTruthy();
});

it("Android 返回先退出暂停层，再离开场景，深链无历史时回到首页", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  window.history.replaceState(null, "", "/#games");
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "去公园种花" }));
  fireEvent.click(await screen.findByRole("button", { name: "暂停" }));
  back(false);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "一起出发" })).toBeTruthy();
  back(false);
  tap("回花园");
  expect(window.location.hash).toBe("#home");
  expect(screen.getByRole("button", { name: "认识日" })).toBeTruthy();
});

it("切后台保存失败后返回前台，会重试最新进度并撤销告警", async () => {
  render(<App />);
  const toggle = await openSound();
  fireEvent.click(toggle);
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new Error("storage blocked");
  });
  const visibility = vi
    .spyOn(document, "visibilityState", "get")
    .mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange"));
  expect(screen.getByText(/浏览器暂时无法保存进度/)).toBeTruthy();
  expect(saved().settings.sound).toBe(true);
  visibility.mockReturnValue("visible");
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(saved().settings.sound).toBe(false);
  expect(screen.queryByText(/浏览器暂时无法保存进度/)).toBeNull();
});

it("浏览器返回和侧滑只暂停，确认后才离开，时间在暂停中冻结", async () => {
  const snap = createSnapshot();
  snap.settings.setupDone = true;
  snap.settings.sound = false;
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snap));
  render(<App />);
  tap("认识日");
  await screen.findByRole("button", { name: "动手玩" }, { timeout: 3000 });
  vi.useFakeTimers();
  act(() => vi.advanceTimersByTime(6500));
  window.history.replaceState(null, "", "#games");
  fireEvent(window, new Event("hashchange"));
  expect(screen.getByText("要回花园休息了吗？")).toBeTruthy();
  act(() => vi.advanceTimersByTime(30000));
  tap("继续玩");
  tap("动手玩");
  fireEvent(window, new Event("popstate"));
  tap("回花园");
  fireEvent(window, new Event("pagehide"));
  expect(saved().learning.days[dayKey(Date.now())].seconds).toBe(6);
  expect(screen.getByRole("button", { name: "认识日" })).toBeTruthy();
});

it("在学习途中到时仍能答题和浇水，回花园才休眠，受限绘本也不能从地址打开", async () => {
  const s = createSnapshot();
  s.settings.sound = false;
  s.settings.limitBooks = true;
  s.learning.days[dayKey(Date.now())] = { ids: [], sessions: 0, seconds: 899 };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(s));
  render(<App />);
  tap("认识日");
  await screen.findByRole("button", { name: "动手玩" }, { timeout: 3000 });
  vi.useFakeTimers();
  await act(async () => vi.advanceTimersByTimeAsync(6500));
  tap("动手玩");
  tap("这次先跳过");
  tap("答案日");
  await act(async () => vi.advanceTimersByTimeAsync(950));
  tap("浇浇水");
  tap("玩好了");
  expect(screen.getByRole("button", { name: "小兔睡着了" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "绘本信箱" })).toBeNull();
  window.history.replaceState(null, "", "#books");
  fireEvent(window, new Event("hashchange"));
  expect(screen.queryByRole("heading", { name: "绘本小书屋" })).toBeNull();
  expect(window.location.hash).toBe("#home");
});

it("仅收到原生后台通知也暂停睡前连播，返回时不计入后台秒数", async () => {
  const snap = createSnapshot();
  snap.settings.bedtime = true;
  snap.books.sun = { unlockedAt: 1, readCount: 0 };
  localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(snap));
  const now = new Date(2026, 5, 4, 21).getTime();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  render(<App />);
  tap("连续听绘本");
  await screen.findByRole("button", { name: "暂停播放" });
  const stateChange = (isActive: boolean) =>
    act(() => native.listeners.get("appStateChange")?.({ isActive }));
  vi.setSystemTime(now + 6000);
  stateChange(false);
  vi.setSystemTime(now + 66000);
  stateChange(true);
  expect(screen.getByRole("button", { name: "继续听" })).toBeTruthy();
  fireEvent(window, new Event("pagehide"));
  expect(saved().learning.days[dayKey(now)].seconds).toBe(6);
});
