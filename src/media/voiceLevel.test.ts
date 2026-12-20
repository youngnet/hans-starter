import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listenForVoice } from "./voiceLevel";

const controller = () => new AbortController();
let samples = 0;
let device: ReturnType<typeof fakeDevice>;
function fakeDevice() {
  const track = Object.assign(new EventTarget(), {
    readyState: "live",
    stop: vi.fn(),
  });
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const getUserMedia = vi.fn(
    async (_constraints: MediaStreamConstraints) => stream,
  );
  const close = vi.fn(async () => {});
  const connect = vi.fn();
  const disconnect = vi.fn();
  const analyser = {
    fftSize: 1024,
    disconnect: vi.fn(),
    getFloatTimeDomainData: (data: Float32Array) => {
      for (let i = 0; i < data.length; i++)
        data[i] = i % 2 === 0 ? samples : -samples;
    },
  };
  class Context {
    state = "running";
    createMediaStreamSource() {
      return { connect, disconnect };
    }
    createAnalyser() {
      return analyser;
    }
    resume = async () => {};
    close = close;
  }
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  return { getUserMedia, stream, track, close, analyser, disconnect, connect };
}
beforeEach(() => {
  vi.useFakeTimers();
  samples = 0;
  device = fakeDevice();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function input(rms: number, ms: number) {
  samples = rms;
  await vi.advanceTimersByTimeAsync(ms);
}
it("忽略底噪和一个短促响声，持续出声后立即关闭麦克风和音频图", async () => {
  const level = vi.fn();
  const result = listenForVoice(controller().signal, level);
  await input(0.018, 700);
  await input(0.27, 65);
  await input(0.018, 250);
  expect(device.track.stop).not.toHaveBeenCalled();
  expect(device.getUserMedia).toHaveBeenCalledWith({ audio: true });
  expect(device.connect).toHaveBeenCalledExactlyOnceWith(device.analyser);
  await input(0.09, 350);
  expect(await result).toBe("heard");
  expect(level.mock.calls.some(([value]) => value > 0)).toBe(true);
  expect(device.track.stop).toHaveBeenCalledTimes(1);
  expect(device.disconnect).toHaveBeenCalledOnce();
  expect(device.analyser.disconnect).toHaveBeenCalledOnce();
  expect(device.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("安静时自动结束，不把静音当成完成", async () => {
  const result = listenForVoice(controller().signal, vi.fn());
  await input(0.001, 8100);
  expect(await result).toBe("quiet");
  expect(device.track.stop).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("等待权限超时后不再监听，迟到的授权会直接关闭", async () => {
  let allow!: (stream: typeof device.stream) => void;
  device.getUserMedia.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        allow = resolve;
      }),
  );
  const level = vi.fn();
  const result = listenForVoice(controller().signal, level);
  await input(0, 20000);
  expect(await result).toBe("timeout");
  expect(device.close).toHaveBeenCalledOnce();
  allow(device.stream);
  await input(0.1, 500);
  expect(device.track.stop).toHaveBeenCalledOnce();
  expect(device.connect).not.toHaveBeenCalled();
  expect(level).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
it("取得音轨后分析器连接失败也要关闭输入", async () => {
  device.connect.mockImplementationOnce(() => {
    throw new Error("无法连接");
  });
  const result = await listenForVoice(controller().signal, vi.fn());
  expect(result).toBe("unavailable");
  expect(device.track.stop).toHaveBeenCalledOnce();
  expect(device.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("正在等待系统授权时退出，迟到的音轨也要立即释放", async () => {
  let allow!: (stream: typeof device.stream) => void;
  device.getUserMedia.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        allow = resolve;
      }),
  );
  const abort = controller();
  const level = vi.fn();
  const result = listenForVoice(abort.signal, level);
  abort.abort();
  expect(await result).toBe("cancelled");
  allow(device.stream);
  await input(0.4, 600);
  expect(device.track.stop).toHaveBeenCalledOnce();
  expect(device.close).toHaveBeenCalledOnce();
  expect(device.connect).not.toHaveBeenCalled();
  expect(level).not.toHaveBeenCalled();
});
it.each(["cancel", "ended"] as const)(
  "听音期间 %s 立即断开输入",
  async (why) => {
    const abort = controller();
    const result = listenForVoice(abort.signal, vi.fn());
    await input(0, 400);
    if (why === "cancel") abort.abort();
    else device.track.dispatchEvent(new Event("ended"));
    expect(device.track.stop).toHaveBeenCalledOnce();
    expect(device.close).toHaveBeenCalledOnce();
    expect(await result).toBe(why === "cancel" ? "cancelled" : "unavailable");
    expect(vi.getTimerCount()).toBe(0);
  },
);
it("拒绝授权与设备不可用提供不同反馈", async () => {
  device.getUserMedia.mockRejectedValueOnce(
    new DOMException("", "NotAllowedError"),
  );
  expect(await listenForVoice(controller().signal, vi.fn())).toBe("denied");
  expect(device.close).toHaveBeenCalledOnce();
  vi.stubGlobal("navigator", {});
  expect(await listenForVoice(controller().signal, vi.fn())).toBe(
    "unavailable",
  );
});
