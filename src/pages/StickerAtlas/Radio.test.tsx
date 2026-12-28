import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { LearningState, ThemeId } from "../../types";

import Radio from "./Radio";

const audio = vi.hoisted(() => ({
  speakRhyme: vi.fn(),
  stopAudio: vi.fn(),
  currentPlayback: vi.fn(() => 1),
  audiblePlayback: vi.fn(() => null),
  observePlayback: vi.fn(() => vi.fn()),
}));

vi.mock("../../media/audioEngine", () => audio);
vi.mock("../../components/Dialog", () => ({
  Dialog: ({ title, children }: { title: string; children: ReactNode }) => (
    <dialog open aria-label={title}>
      {children}
    </dialog>
  ),
}));
function state(overrides: Partial<LearningState> = {}): LearningState {
  return {
    progress: {},
    parentKnown: [],
    confusions: {},
    reviewedConfusions: {},
    sessions: 0,
    badges: {},
    days: {},
    ...overrides,
  };
}

describe("Radio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    audio.speakRhyme.mockResolvedValue(true);
  });

  afterEach(() => cleanup());

  it("空唱片架只保留一张预告，有童谣时先列可听的", () => {
    const view = render(<Radio state={state()} sound />);
    expect(screen.getAllByRole("button", { name: /未解锁/ })).toHaveLength(1);
    view.rerender(
      <Radio
        state={state({ badges: { "theme-family": { earnedAt: 1, tier: 3 } } })}
        sound
      />,
    );
    expect(
      screen
        .getAllByRole("button", { name: /主题/ })[0]
        .getAttribute("aria-label"),
    ).toContain("家人主题");
  });
  it("shows all ten theme doors and counts only actually completed letters", () => {
    render(
      <Radio
        state={state({
          badges: { "theme-park": { earnedAt: 1, tier: 3 } },
          parentKnown: ["shan"],
          progress: {
            ri: { completedAt: 1 } as LearningState["progress"][string],
          },
        })}
        sound={true}
      />,
    );

    expect(screen.getByRole("heading", { name: "小兔留声机" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /主题/ })).toHaveLength(10);
    expect(screen.getByText(/公园.*已集齐/)).toBeTruthy();
    expect(screen.getByText(/家人.*还差 25 个/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /公园主题/ })).toHaveProperty(
      "disabled",
      false,
    );
    expect(screen.getByRole("button", { name: /动物主题/ })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("opens the unlocked rhyme in a dialog and chains the four lines", () => {
    render(
      <Radio
        state={state({
          badges: { "theme-park": { earnedAt: 1, tier: 3 } },
        })}
        sound={true}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /公园主题/ }));
    expect(screen.getByRole("dialog", { name: "弯弯的小河" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "播放童谣" }));
    expect(audio.speakRhyme).toHaveBeenCalledWith(
      "park" satisfies ThemeId,
      0,
      expect.any(Function),
      expect.any(Function),
    );

    const firstEnded = audio.speakRhyme.mock.calls[0][2] as () => void;
    act(firstEnded);
    expect(audio.speakRhyme).toHaveBeenLastCalledWith(
      "park",
      1,
      expect.any(Function),
      expect.any(Function),
    );
    fireEvent.click(screen.getByRole("button", { name: "暂停童谣" }));
    act(audio.speakRhyme.mock.calls[1][2]);
    expect(audio.speakRhyme).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "继续听" }));
    expect(audio.speakRhyme.mock.calls[2][1]).toBe(1);
    for (const i of [2, 3, 4]) act(audio.speakRhyme.mock.calls[i][2]);
    expect(audio.speakRhyme.mock.calls.map((args) => args[1])).toEqual([
      0, 1, 1, 2, 3,
    ]);
    expect(screen.getByRole("button", { name: "播放童谣" })).toBeTruthy();
  });

  it("静音可逐句点亮，不要求开启声音", () => {
    render(
      <Radio
        state={state({ badges: { "theme-park": { earnedAt: 1, tier: 3 } } })}
        sound={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /公园主题/ }));
    fireEvent.click(screen.getByRole("button", { name: "静音陪读" }));
    expect(screen.getByRole("status").textContent).toContain("点一行");
    const line = screen.getByRole("list").querySelector("button")!;
    fireEvent.click(line);
    expect(line.getAttribute("aria-pressed")).toBe("true");
    expect(audio.speakRhyme).not.toHaveBeenCalled();
  });
});
