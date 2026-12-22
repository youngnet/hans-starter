import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createSnapshot } from "../domain/storage";
import BedtimePlayer from "./BedtimePlayer";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("睡前连播只读解锁书，末页记一次阅读并说晚安，暂停时不串页", async () => {
  const clips: { src: string; onended?: () => void }[] = [];
  vi.stubGlobal(
    "Audio",
    class {
      ended = true;
      play = async () => {};
      pause() {}
      constructor(public src: string) {
        clips.push(this);
      }
    },
  );
  const snap = createSnapshot();
  snap.books.sun = { unlockedAt: 1, readCount: 0 };
  const read = vi.fn();
  render(
    <BedtimePlayer
      snapshot={snap}
      mode="books"
      onRead={read}
      onExit={vi.fn()}
    />,
  );
  expect(clips[0].src).toContain("books/sun-0");
  fireEvent.click(screen.getByRole("button", { name: "暂停播放" }));
  await act(async () => clips[0].onended!());
  expect(clips).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "继续听" }));
  for (let i = 0; i < 4; i++) await act(async () => clips.at(-1)!.onended!());
  expect(read).toHaveBeenCalledTimes(1);
  expect(clips.at(-1)?.src).toContain("guides/goodnight");
  await act(async () => clips.at(-1)!.onended!());
  expect(screen.getByText("晚安，做个好梦")).toBeTruthy();
});
it("读到一半到达绘本限额，只听完这本和晚安，不开始下一本", async () => {
  const clips: { src: string; onended?: () => void }[] = [];
  vi.stubGlobal(
    "Audio",
    class {
      ended = true;
      play = async () => {};
      pause() {}
      constructor(public src: string) {
        clips.push(this);
      }
    },
  );
  const snap = createSnapshot();
  const { books } = await import("../domain/books");
  for (const book of books.slice(0, 2))
    snap.books[book.id] = { unlockedAt: 1, readCount: 0 };
  const props = {
    snapshot: snap,
    mode: "books" as const,
    onRead: vi.fn(),
    onExit: vi.fn(),
  };
  const view = render(<BedtimePlayer {...props} />);
  await act(async () => clips.at(-1)!.onended!());
  view.rerender(<BedtimePlayer {...props} stopAfterCurrent />);
  for (let i = 1; i <= 4; i++) await act(async () => clips.at(-1)!.onended!());
  expect(props.onRead).toHaveBeenCalledTimes(1);
  expect(clips.at(-1)?.src).toContain("guides/goodnight");
  expect(screen.getByText("晚安，做个好梦")).toBeTruthy();
});
