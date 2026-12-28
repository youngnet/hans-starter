import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MicrophoneSetting } from "./MicrophoneSetting";

function setup(enabled = false) {
  const change = vi.fn();
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] };
  const getUserMedia = vi.fn(async () => stream);
  const query = vi.fn(async () => ({ state: "granted" }));
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia },
    permissions: { query },
  });
  const view = render(<MicrophoneSetting enabled={enabled} change={change} />);
  const toggle = () => fireEvent.click(screen.getByRole("switch"));
  return { change, stop, query, getUserMedia, stream, view, toggle };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("家长主动开启后立即释放测试音轨，确认已有授权才启用", async () => {
  const { change, stop, query, getUserMedia, toggle } = setup();
  expect(getUserMedia).not.toHaveBeenCalled();
  await act(async () => {
    toggle();
  });
  expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
  expect(stop).toHaveBeenCalledOnce();
  expect(stop.mock.invocationCallOrder[0]).toBeLessThan(
    query.mock.invocationCallOrder[0],
  );
  expect(change.mock.calls).toEqual([[true]]);
});

it.each(["denied", "unknown", "prompt"])(
  "授权失败或状态无法确认时保留自读 %s",
  async (mode) => {
    const { change, stop, query, getUserMedia, toggle } = setup();
    if (mode === "denied")
      getUserMedia.mockRejectedValueOnce(
        new DOMException("", "NotAllowedError"),
      );
    if (mode === "unknown")
      query.mockRejectedValueOnce(new Error("unsupported"));
    if (mode === "prompt") query.mockResolvedValueOnce({ state: "prompt" });
    await act(async () => {
      toggle();
    });
    expect(stop).toHaveBeenCalledTimes(mode === "denied" ? 0 : 1);
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("无麦跟读");
  },
);

it.each(["cancel", "leave"])(
  "取消或退出后的授权也只释放音轨，不再启用 %s",
  async (mode) => {
    const { change, stop, getUserMedia, stream, view, toggle } = setup();
    let release!: (value: typeof stream) => void;
    getUserMedia.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    toggle();
    expect(screen.getByText(/可取消/)).toBeTruthy();
    if (mode === "cancel") toggle();
    else view.unmount();
    await act(async () => release(stream));
    expect(stop).toHaveBeenCalledOnce();
    expect(change).not.toHaveBeenCalledWith(true);
  },
);

it("关闭音量检测无需再次申请权限", () => {
  const { change, getUserMedia, toggle } = setup(true);
  toggle();
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(change.mock.calls).toEqual([[false]]);
});
