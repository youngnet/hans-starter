import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useState } from "react";
import type { ParkEvent, ParkRecord, ParkSession } from "./contracts";
import { transitionPark } from "./session";
import { WorldActivity } from "./WorldActivity";
import { speakCharacter } from "../media/audioEngine";

vi.mock("../media/audioEngine", () => ({
  speakCharacter: vi.fn().mockResolvedValue(true),
  speakStory: vi.fn().mockResolvedValue(true),
  stopAudio: vi.fn(),
  speakGuide: vi.fn(),
}));
vi.mock("./engine/ParkGame", () => ({ ParkGame: () => <div>公园画面</div> }));

const quiz: ParkSession = {
  version: 1,
  taskIndex: 0,
  phase: "quiz",
  heard: false,
  helped: false,
  retried: false,
  answered: false,
  flowerUnlocked: false,
};
let records: ParkRecord[];
function Harness({
  sound = true,
  initial = quiz,
}: {
  sound?: boolean;
  initial?: ParkSession;
}) {
  const [session, setSession] = useState(initial);
  function send(event: ParkEvent) {
    const next = transitionPark(session, event);
    records.push(...next.records);
    setSession(next.session);
  }
  return (
    <WorldActivity
      session={session}
      settings={{ sound, pinyin: false, sessionMinutes: 5 }}
      onEvent={send}
      onExit={() => {}}
    />
  );
}
beforeEach(() => {
  records = [];
  vi.mocked(speakCharacter).mockReset().mockResolvedValue(true);
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

it("没有听到题目时答对只记录辅助完成，重复点击不重复记题", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([{ id: "shui", outcome: "assisted" }]);
});

it("有效听题后首次选对记无提示首答，题目阶段没有场景配图", async () => {
  render(<Harness />);
  expect(screen.queryByText("公园画面")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "听题目" }));
  await waitFor(() =>
    expect(screen.getByText("听到了，选一个字吧。")).toBeTruthy(),
  );
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([{ id: "shui", outcome: "independent" }]);
});

it("静音陪读与播放失败提供文字帮助且不会误记无提示首答", async () => {
  vi.mocked(speakCharacter).mockResolvedValue(false);
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "听题目" }));
  await waitFor(() =>
    expect(screen.getByText(/请和家人一起读：水/)).toBeTruthy(),
  );
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([{ id: "shui", outcome: "assisted" }]);
});

it("看提示和答错重试后均只能算辅助完成", async () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "听题目" }));
  await waitFor(() =>
    expect(screen.getByText("听到了，选一个字吧。")).toBeTruthy(),
  );
  fireEvent.click(screen.getByRole("button", { name: "选字花" }));
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([
    { id: "shui", outcome: "incorrect" },
    { id: "shui", outcome: "assisted" },
  ]);
});

it("暂停会使尚未完成的听题结果失效，恢复后不会沿用旧播放证明", async () => {
  let resolve!: (value: boolean) => void;
  vi.mocked(speakCharacter).mockReturnValue(
    new Promise<boolean>((done) => {
      resolve = done;
    }),
  );
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "听题目" }));
  fireEvent.click(screen.getByRole("button", { name: "暂停" }));
  resolve(true);
  fireEvent.click(screen.getByRole("button", { name: "继续玩" }));
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([{ id: "shui", outcome: "assisted" }]);
});

it("暂停对话框支持取消返回，不留下阻塞操作的遮罩", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "暂停" }));
  fireEvent(
    screen.getByRole("dialog"),
    new Event("cancel", { cancelable: true }),
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([{ id: "shui", outcome: "assisted" }]);
});

it("重新进入听题页面时不沿用退出前的听音证明", () => {
  render(<Harness initial={{ ...quiz, heard: true }} />);
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([{ id: "shui", outcome: "assisted" }]);
});
