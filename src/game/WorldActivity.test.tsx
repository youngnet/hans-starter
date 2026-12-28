import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useRef, useState } from "react";
import type { ParkEvent, ParkRecord, ParkSession } from "./contracts";
import { transitionPark } from "./session";
import { WorldActivity } from "./WorldActivity";
import { speakCharacter, speakGuide } from "../media/audioEngine";

vi.mock("../media/audioEngine", () => ({
  speakCharacter: vi.fn(async () => true),
  speakStory: vi.fn(async () => true),
  stopAudio: vi.fn(),
  speakGuide: vi.fn(async () => true),
  playSequence: vi.fn(async () => true),
  currentPlayback: () => 0,
  audioTimeoutMs: 8000,
  observePlayback: () => () => {},
  speechBusy: () => false,
  feedback: vi.fn(),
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
  const current = useRef(session);
  function send(event: ParkEvent) {
    const next = transitionPark(current.current, event);
    current.current = next.session;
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
  vi.mocked(speakGuide).mockClear();
  vi.mocked(speakCharacter).mockReset().mockResolvedValue(true);
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);

it("题音开始前不能抢答，听到后只提交一次", async () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([]);
  await screen.findByText("听到了，选一个字吧。");
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([{ id: "shui", outcome: "independent" }]);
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

it.each([true, false])(
  "静音或播放失败转为样字匹配，声音开关 %s",
  async (sound) => {
    vi.mocked(speakCharacter).mockResolvedValue(false);
    render(<Harness sound={sound} />);
    await screen.findByLabelText("样字水");
    if (!sound) expect(speakCharacter).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "选字水" }));
    expect(records).toEqual([{ id: "shui", outcome: "assisted" }]);
  },
);

it("看提示和答错重试后均只能算辅助完成", async () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "听题目" }));
  await waitFor(() =>
    expect(screen.getByText("听到了，选一个字吧。")).toBeTruthy(),
  );
  fireEvent.click(screen.getByRole("button", { name: "选字花" }));
  expect(
    screen.getByRole("button", { name: "选字花" }).hasAttribute("disabled"),
  ).toBe(true);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "选字水" }).hasAttribute("disabled"),
    ).toBe(false),
  );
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
  expect(records).toEqual([]);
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
  expect(records).toEqual([]);
});

it("重新进入听题页面时不沿用退出前的听音证明", () => {
  render(<Harness initial={{ ...quiz, heard: true }} />);
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([]);
});

it("开场、任务和完成后的字卡会自动播报，孩子不必再找喇叭", () => {
  const view = render(<Harness initial={{ ...quiz, phase: "intro" }} />);
  expect(speakGuide).toHaveBeenCalledWith("park-intro");
  fireEvent.click(screen.getByRole("button", { name: "一起出发" }));
  expect(speakGuide).toHaveBeenCalledWith("park-water");
  view.unmount();
  render(<Harness initial={{ ...quiz, phase: "card" }} />);
  expect(speakCharacter).toHaveBeenCalledWith("shui");
});

it("主动看样字不会误记独立，答对后自动开始下一任务", async () => {
  render(<Harness />);
  await screen.findByText("听到了，选一个字吧。");
  fireEvent.click(screen.getByRole("button", { name: "请小兔帮帮忙" }));
  fireEvent.click(screen.getByRole("button", { name: "选字水" }));
  expect(records).toEqual([{ id: "shui", outcome: "assisted" }]);
  await screen.findByRole("button", { name: "听任务" }, { timeout: 2000 });
  expect(speakGuide).toHaveBeenCalledWith("park-flower");
});
