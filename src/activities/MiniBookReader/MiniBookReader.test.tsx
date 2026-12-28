import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import type { Book } from "../../domain/books";
import type { AppSettings } from "../../types";
import MiniBookReader from "./index";

const audio = vi.hoisted(() => ({
  speakBookPage: vi.fn(),
  speakBookLetter: vi.fn(() => Promise.resolve(true)),
  feedback: vi.fn(),
  stopAudio: vi.fn(),
}));

vi.mock("../../media/audioEngine", () => audio);

import { createSnapshot } from "../../domain/storage";
const settings: AppSettings = {
  ...createSnapshot().settings,
  sound: true,
  pinyin: false,
  sessionMinutes: 5,
  enableStroke: true,
  enableSfx: true,
  enableSpeakAlong: true,
  dailyNewLimit: 3,
  quizChoices: "auto",
};

const book: Book = {
  id: "moon-garden",
  title: "月亮的花园",
  level: 1,
  threshold: 2,
  pages: [
    {
      text: "月亮出来了。",
      image: "/books/moon-1.webp",
      alt: "月亮照着花园",
      spots: [
        { x: 28, y: 44, label: "点亮小星星", effect: "sparkle" },
        { x: 76, y: 63, label: "让叶子摇一摇", effect: "leaf" },
      ],
    },
    {
      text: "小兔说晚安。",
      image: "/books/moon-2.webp",
      alt: "小兔在月光下说晚安",
      spots: [{ x: 56, y: 58, label: "听小兔说话", effect: "heart" }],
    },
  ],
};

function renderReader(
  overrides: Partial<ComponentProps<typeof MiniBookReader>> = {},
) {
  return render(
    <MiniBookReader
      book={book}
      settings={settings}
      startPage={0}
      onPage={vi.fn()}
      onComplete={vi.fn()}
      onExit={vi.fn()}
      {...overrides}
    />,
  );
}

describe("MiniBookReader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    audio.speakBookPage.mockImplementation(() => Promise.resolve(true));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Reflect.deleteProperty(document, "visibilityState");
  });

  it("翻页声只在页码变化时响起，并在本页朗读的清理动作之后", () => {
    renderReader();
    expect(audio.feedback).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    expect(audio.feedback).toHaveBeenCalledWith("turn", true);
    expect(audio.feedback.mock.invocationCallOrder[0]).toBeGreaterThan(
      audio.speakBookPage.mock.invocationCallOrder[1],
    );
    fireEvent.click(screen.getByRole("button", { name: "自己读" }));
    expect(audio.feedback).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "上一页" }));
    expect(audio.feedback).toHaveBeenCalledTimes(2);
  });

  it("按短句换行，保留标点之后的原文点读位置", () => {
    const page = { ...book.pages[0], text: "你在前，我在后，走上彩虹桥！" };
    const { container } = renderReader({ book: { ...book, pages: [page] } });
    expect(
      [...container.querySelectorAll(".mini-book-phrase")].map(
        (el) => el.textContent,
      ),
    ).toEqual(["你在前，", "我在后，", "走上彩虹桥！"]);
    expect(screen.getByTestId("book-letter-8").textContent).toBe("走");
    fireEvent.click(screen.getByTestId("book-letter-8"));
    expect(audio.speakBookLetter).toHaveBeenCalledWith("走");
  });

  it("连续数数不在顿号处折行，点读和随声高亮仍能区分前后两个三", async () => {
    const page = { ...book.pages[0], text: "一、二、三，三只小鸟！" };
    const { container } = renderReader({ book: { ...book, pages: [page] } });
    expect(
      [...container.querySelectorAll(".mini-book-phrase")].map(
        (el) => el.textContent,
      ),
    ).toEqual(["一、二、三，", "三只小鸟！"]);
    const highlight = audio.speakBookPage.mock.calls[0][3];
    highlight(4);
    await waitFor(() =>
      expect(screen.getByTestId("book-letter-4").dataset.highlighted).toBe(
        "true",
      ),
    );
    fireEvent.click(screen.getByTestId("book-letter-6"));
    expect(screen.getByTestId("book-letter-6").dataset.highlighted).toBe(
      "true",
    );
    expect(screen.getByTestId("book-letter-4").dataset.highlighted).toBe(
      "false",
    );
  });

  it("shows a large 16:10 illustration, progress, and accessible page controls", () => {
    renderReader();

    expect(screen.getByRole("heading", { name: "月亮的花园" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "月亮照着花园" })).toBeTruthy();
    expect(screen.getByText("第 1 / 2 页")).toBeTruthy();
    expect(screen.getByRole("button", { name: "上一页" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByRole("button", { name: "下一页" })).toHaveProperty(
      "disabled",
      false,
    );
    expect(screen.getByRole("button", { name: "退出绘本" })).toBeTruthy();
    expect(audio.speakBookPage).toHaveBeenCalledWith(
      "moon-garden",
      0,
      "月亮出来了。",
      expect.any(Function),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("turns pages manually and never turns automatically when speech ends", async () => {
    const onPage = vi.fn();
    renderReader({ onPage });
    const ended = audio.speakBookPage.mock.calls[0][4] as () => void;
    ended();
    expect(screen.getByText("第 1 / 2 页")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    await waitFor(() => expect(screen.getByText("第 2 / 2 页")).toBeTruthy());
    expect(onPage).toHaveBeenCalledWith(1);
    expect(audio.speakBookPage).toHaveBeenLastCalledWith(
      "moon-garden",
      1,
      "小兔说晚安。",
      expect.any(Function),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("主动选连续听才在自然播完后翻页，末页不自动退出", () => {
    vi.useFakeTimers();
    const onPage = vi.fn(),
      onExit = vi.fn(),
      onComplete = vi.fn();
    renderReader({ onPage, onExit, onComplete });
    act(() => audio.speakBookPage.mock.calls[0][4]());
    act(() => vi.advanceTimersByTime(5000));
    expect(onPage).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole("button", { name: "下一页" })
        .classList.contains("is-ready"),
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "连续听" }));
    act(() => audio.speakBookPage.mock.calls.at(-1)![4]());
    act(() => vi.advanceTimersByTime(1800));
    expect(onPage).toHaveBeenCalledWith(1);
    act(() => audio.speakBookPage.mock.calls.at(-1)![4]());
    act(() => vi.advanceTimersByTime(6000));
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onExit).not.toHaveBeenCalled();
  });

  it.each(["点亮小星星", "点读字：月", "自己读", "休息一下", "点图"])(
    "连播等待翻页时，%s 立即保留本页",
    (action) => {
      vi.useFakeTimers();
      const onPage = vi.fn();
      renderReader({ onPage });
      fireEvent.click(screen.getByRole("button", { name: "连续听" }));
      act(() => audio.speakBookPage.mock.calls.at(-1)![4]());
      if (action === "点图") fireEvent.pointerDown(screen.getByRole("img"));
      else fireEvent.click(screen.getByRole("button", { name: action }));
      act(() => vi.advanceTimersByTime(3000));
      expect(onPage).not.toHaveBeenCalled();
      expect(
        screen
          .getByRole("button", { name: "连续听" })
          .getAttribute("aria-pressed"),
      ).toBe("false");
    },
  );

  it("朗读失败和静音均可逐页读，不会继续连播", () => {
    vi.useFakeTimers();
    const onPage = vi.fn();
    const view = renderReader({ onPage });
    fireEvent.click(screen.getByRole("button", { name: "连续听" }));
    const track = audio.speakBookPage.mock.calls.at(-1)!;
    act(() => track[5]());
    act(() => track[4]());
    act(() => vi.advanceTimersByTime(4000));
    expect(onPage).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("点箭头");
    view.unmount();
    renderReader({ settings: { ...settings, sound: false } });
    expect(screen.queryByRole("button", { name: "连续听" })).toBeNull();
  });

  it("highlights spoken characters, reads a tapped character, and reports completion once", async () => {
    const onComplete = vi.fn();
    renderReader({ onComplete });
    const highlight = audio.speakBookPage.mock.calls[0][3] as (
      index: number,
    ) => void;
    highlight(1);
    await waitFor(() =>
      expect(
        screen.getByTestId("book-letter-1").getAttribute("data-highlighted"),
      ).toBe("true"),
    );

    fireEvent.click(screen.getByRole("button", { name: "点读字：亮" }));
    expect(audio.speakBookLetter).toHaveBeenCalledWith("亮");

    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    await waitFor(() => expect(screen.getByText("第 2 / 2 页")).toBeTruthy());
    const finalEnded = audio.speakBookPage.mock.calls.at(-1)?.[4] as () => void;
    finalEnded();
    finalEnded();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("gives real feedback for illustration spots and requires confirmation before exit", () => {
    const onExit = vi.fn();
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute("open");
    };
    renderReader({ onExit });

    fireEvent.click(screen.getByRole("button", { name: "点亮小星星" }));
    expect(audio.feedback).toHaveBeenCalledWith("bloom", true);
    expect(screen.getByRole("status").textContent).toContain("点亮小星星");
    expect(screen.queryByRole("button", { name: "关闭声音" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "退出绘本" }));
    expect(onExit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "回花园" }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(audio.stopAudio).toHaveBeenCalled();
  });

  it("pauses on a hidden document and can resume without changing the page", () => {
    renderReader();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByRole("status").textContent).toMatch(/暂停/);
    expect(screen.getByText("第 1 / 2 页")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "继续阅读" }));
    expect(screen.getByRole("status").textContent).not.toMatch(/已暂停/);
  });

  it("uses one rest toggle and keeps reading mode and point reading independent", () => {
    renderReader();

    expect(screen.queryByRole("button", { name: "暂停朗读" })).toBeNull();
    const rest = screen.getByRole("button", { name: "休息一下" });
    fireEvent.click(rest);
    fireEvent.click(screen.getByRole("button", { name: "点读字：月" }));
    expect(audio.speakBookLetter).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "自己读" }));
    expect(screen.getByRole("button", { name: "继续阅读" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "继续阅读" }));
    fireEvent.click(screen.getByRole("button", { name: "自己读" }));
    fireEvent.click(screen.getByRole("button", { name: "点读字：月" }));
    expect(audio.speakBookLetter).toHaveBeenCalledWith("月");
  });

  it("stops narration on pagehide even when visibilityState is still visible", () => {
    renderReader();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    fireEvent(window, new Event("pagehide"));
    expect(audio.stopAudio).toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toMatch(/后台/);
  });
  it("keeps punctuation silent and lets families finish a muted read", () => {
    const onComplete = vi.fn(),
      onExit = vi.fn();
    renderReader({
      settings: { ...settings, sound: false },
      onComplete,
      onExit,
      startPage: 1,
    });
    expect(screen.queryByRole("button", { name: "点读字：。" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "读完啦" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledOnce();
  });
  it("can restart the page after tapping a single character", () => {
    renderReader();
    fireEvent.click(screen.getByRole("button", { name: "点读字：亮" }));
    fireEvent.click(screen.getByRole("button", { name: "再听一遍" }));
    expect(audio.speakBookPage).toHaveBeenCalledTimes(2);
  });

  it("defaults to story mode and lets self-readers turn pages without narration", async () => {
    const onPage = vi.fn();
    renderReader({ onPage });

    expect(
      screen
        .getByRole("button", { name: "听故事" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "自己读" }));

    expect(
      screen
        .getByRole("button", { name: "自己读" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(audio.stopAudio).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    await waitFor(() => expect(screen.getByText("第 2 / 2 页")).toBeTruthy());
    expect(onPage).toHaveBeenCalledWith(1);
    expect(audio.speakBookPage).toHaveBeenCalledTimes(1);
  });

  it("restarts narration only after switching back to story mode", () => {
    renderReader();
    fireEvent.click(screen.getByRole("button", { name: "自己读" }));
    fireEvent.click(screen.getByRole("button", { name: "听故事" }));
    expect(audio.speakBookPage).toHaveBeenCalledTimes(2);
  });

  it("点读按正文下标使用读音覆盖，没有覆盖时使用单字原音", () => {
    renderReader({
      book: { ...book, pages: [{ ...book.pages[0], readings: { 4: "le5" } }] },
    });
    fireEvent.click(screen.getByRole("button", { name: "点读字：了" }));
    expect(audio.speakBookLetter).toHaveBeenCalledWith("了", "le5");
  });
  it("shows muted feedback while keeping self-read controls usable", () => {
    renderReader({ settings: { ...settings, sound: false } });

    expect(screen.queryByRole("button", { name: "开启声音" })).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/静音/);
    fireEvent.click(screen.getByRole("button", { name: "自己读" }));
    fireEvent.click(screen.getByRole("button", { name: "点读字：月" }));
    expect(audio.speakBookLetter).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("book-letter-0").getAttribute("data-highlighted"),
    ).toBe("true");
  });

  it("finishes manually only once from self-read mode", () => {
    const onComplete = vi.fn();
    const onExit = vi.fn();
    renderReader({ onComplete, onExit, startPage: 1 });
    fireEvent.click(screen.getByRole("button", { name: "自己读" }));
    fireEvent.click(screen.getByRole("button", { name: "读完啦" }));
    fireEvent.click(screen.getByRole("button", { name: "读完啦" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("keeps self-read free of the repeat control", () => {
    renderReader();
    fireEvent.click(screen.getByRole("button", { name: "自己读" }));
    expect(screen.queryByRole("button", { name: "再听一遍" })).toBeNull();
  });

  it("keeps completion single-counted and leaves an exit entry after narration ends", () => {
    const onComplete = vi.fn();
    const onExit = vi.fn();
    renderReader({ onComplete, onExit, startPage: 1 });
    const ended = audio.speakBookPage.mock.calls[0][4] as () => void;
    ended();
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "退出绘本" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "读完啦" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
