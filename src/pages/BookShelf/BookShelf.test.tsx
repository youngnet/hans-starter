import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSnapshot, type AppSnapshot } from "../../domain/storage";
import { books } from "../../domain/books";
import { speakGuide } from "../../media/audioEngine";
import BookShelf from "./index";

vi.mock("../../media/audioEngine", () => ({
  speakGuide: vi.fn(async () => true),
  stopAudio: vi.fn(),
}));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  vi.clearAllMocks();
});
afterEach(cleanup);

function shelf(entries: AppSnapshot["books"] = {}, resting = false) {
  const learn = vi.fn(),
    read = vi.fn();
  render(
    <BookShelf
      learning={createSnapshot().learning}
      shelf={entries}
      read={read}
      learn={learn}
      sound
      resting={resting}
      bedtime={false}
    />,
  );
  return { learn, read };
}
it("空书架不邀请听故事，锁住的书先播标题，可退回或主动找种子", () => {
  const { learn, read } = shelf();
  expect(speakGuide).not.toHaveBeenCalled();
  const cover = screen.getByRole("button", { name: /月亮下水了，再学/ });
  fireEvent.click(cover);
  expect(speakGuide).toHaveBeenCalledWith("gift-book-sun");
  expect(read).not.toHaveBeenCalled();
  expect(learn).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog")).getByText("回书架"));
  expect(learn).not.toHaveBeenCalled();
  fireEvent.click(cover);
  fireEvent.click(screen.getByRole("button", { name: "找种子" }));
  expect(learn).toHaveBeenCalledOnce();
  expect(learn.mock.calls[0][0].length).toBeGreaterThan(0);
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("最先推荐上次没读完的书，休息时只保留解锁的绘本", () => {
  const { read } = shelf(
    {
      sun: { unlockedAt: 10, readCount: 0 },
      pond: { unlockedAt: 12, readCount: 0, page: 1, lastReadAt: 15 },
      cart: { unlockedAt: 14, readCount: 1, page: 2, lastReadAt: 18 },
    },
    true,
  );
  const recommended = screen.getByRole("button", { name: /接着读.*大车上山/ });
  fireEvent.click(recommended);
  expect(read).toHaveBeenCalledWith(books.find((b) => b.id === "cart"));
  expect(screen.queryByRole("button", { name: /再学/ })).toBeNull();
  expect(screen.queryByRole("navigation")).toBeNull();
});
