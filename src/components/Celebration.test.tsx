import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { books } from "../domain/books";
import { accessories } from "../domain/garden";
import { feedback, speakGuide } from "../media/audioEngine";
import { BadgeDialog, CompletionReward, RoundBadges } from "./Celebration";

vi.mock("../media/audioEngine", () => ({
  feedback: vi.fn(),
  speakGuide: vi.fn(),
  stopAudio: vi.fn(),
}));

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const reward = {
  effect: vi.fn(),
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("同时收到来信和配饰时只拆信，看到书名再进入阅读", () => {
  const read = vi.fn();
  render(
    <CompletionReward
      {...reward}
      newBook={books[0]}
      newAccessory={accessories[0]}
      onRead={read}
    />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: "解开蝴蝶结" })).toBeNull();
  const letter = button("拆信");
  letter.focus();
  fireEvent.click(letter);
  expect(read).not.toHaveBeenCalled();
  expect(screen.getByText("月亮下水了")).toBeTruthy();
  expect(button(/一起读/)).toBe(document.activeElement);
  fireEvent.click(button(/一起读/));
  expect(read).toHaveBeenCalledWith(books[0]);
  expect(reward.effect.mock.calls).toEqual([["letter"]]);
});

it("两次拆礼后才可穿戴，快速点击只穿戴一次并保留配饰名称", () => {
  const wear = vi.fn();
  render(
    <CompletionReward
      {...reward}
      sound
      newAccessory={accessories[0]}
      onWear={wear}
    />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText(/小花胸针/)).toBeNull();
  fireEvent.click(button("解开蝴蝶结"));
  expect(screen.queryByText(/小花胸针/)).toBeNull();
  fireEvent.click(button("打开礼盒"));
  // 语音会清空正在播放的音效，开盒声要排在语音启动之后。
  expect(speakGuide).toHaveBeenCalledWith("gift-flower");
  expect(vi.mocked(speakGuide).mock.invocationCallOrder[0]).toBeLessThan(
    reward.effect.mock.invocationCallOrder[1],
  );
  expect(wear).not.toHaveBeenCalled();
  const putOn = button("戴上小花胸针");
  fireEvent.click(putOn);
  fireEvent.click(putOn);
  expect(wear).toHaveBeenCalledOnce();
  expect(wear).toHaveBeenCalledWith(accessories[0]);
  expect(screen.getByRole("status").textContent).toContain("小花胸针");
  expect(reward.effect.mock.calls).toEqual([["ribbon"], ["badge"], ["bloom"]]);
});

it("没有来信或配饰时不弹儿童盲盒", () => {
  const view = render(<CompletionReward {...reward} />);
  expect(view.container.textContent).toBe("");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("本轮只展示新增和升级的徽章，点开详情后可回到原来的徽章", () => {
  const before = {
    learn: { earnedAt: 1 },
    "theme-park": { earnedAt: 2, tier: 1 as const },
  };
  render(
    <RoundBadges
      before={before}
      badges={{
        ...before,
        "theme-park": { earnedAt: 2, tier: 2, upgradedAt: 3, featuredId: "ri" },
        writer: { earnedAt: 3 },
      }}
      sound
      enableSfx
    />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("小小探索家")).toBeNull();
  expect(document.querySelectorAll(".round-medal .reward-burst")).toHaveLength(
    1,
  );
  expect(button("查看萤火虫画家")).toBeTruthy();
  const medal = button(/查看公园寻宝/);
  medal.focus();
  fireEvent.click(medal);
  expect(screen.getByRole("dialog").textContent).not.toContain("拍拍小手");
  fireEvent.click(button("翻看徽章"));
  expect(screen.getByText("日")).toBeTruthy();
  expect(screen.getByRole("dialog").textContent).toContain("白银");
  expect(vi.mocked(feedback).mock.calls).toEqual([
    ["badge", true],
    ["turn", true],
  ]);
  fireEvent.click(button("看好啦"));
  expect(document.activeElement).toBe(medal);
});

it.each([
  [false, true],
  [true, false],
])(
  "声音 %s、互动音效 %s 关闭任一项时不播放徽章音效，语音开关独立",
  (sound, enableSfx) => {
    render(
      <BadgeDialog
        badgeId="reader"
        record={{ earnedAt: 123 }}
        sound={sound}
        enableSfx={enableSfx}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(button("翻看徽章"));
    expect(feedback).not.toHaveBeenCalledWith(expect.anything(), true);
    if (sound) {
      fireEvent.click(button("听小兔鼓励"));
      expect(speakGuide).toHaveBeenCalledWith("done");
    } else expect(screen.queryByLabelText("听小兔鼓励")).toBeNull();
  },
);
