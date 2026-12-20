import { afterEach, expect, it, vi } from "vitest";

function device() {
  const request = vi.fn().mockResolvedValue({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(1),
  });
  const decode = vi.fn().mockResolvedValue({ duration: 10 });
  const start = vi.fn(),
    stop = vi.fn(),
    resume = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("fetch", request);
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "suspended";
      resume = resume;
      decodeAudioData = decode;
      createBufferSource() {
        return { start, stop, connect: vi.fn(), disconnect: vi.fn() };
      }
    },
  );
  return { request, decode, start, stop, resume };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("静音不请求，连续触碰只解码一次且不补播过期反馈", async () => {
  const { feedback, stopAudio } = await import("./audioEngine");
  const { start, stop, decode, request, resume } = device();
  feedback("tap", false);
  expect(request).not.toHaveBeenCalled();
  feedback("water", true);
  feedback("bird", true);
  await flush();
  expect(resume).toHaveBeenCalled();
  expect(start).toHaveBeenCalledOnce();
  feedback("water", true);
  await flush();
  expect(request).toHaveBeenCalledOnce();
  expect(decode).toHaveBeenCalledOnce();
  expect(start).toHaveBeenCalledTimes(2);
  expect(start.mock.calls[1][1]).not.toBe(start.mock.calls[0][1]);
  stopAudio();
  expect(stop).toHaveBeenCalled();
});

it("预解码期间切换朗读，取消待播放的采样并允许后续复用", async () => {
  const { feedback, speakCharacter, stopAudio } = await import("./audioEngine");
  const { start, decode } = device();
  vi.stubGlobal(
    "Audio",
    class {
      play() {
        return Promise.resolve();
      }
      pause() {}
    },
  );
  feedback("water", true);
  await speakCharacter("shan");
  await flush();
  expect(start).not.toHaveBeenCalled();
  feedback("turn", true);
  await flush();
  expect(decode).toHaveBeenCalledOnce();
  expect(start).toHaveBeenCalledOnce();
  stopAudio();
});

it("资源缺失或解码失败不会阻塞操作，下次手势可重试", async () => {
  const { feedback, stopAudio } = await import("./audioEngine");
  const { start, decode, request } = device();
  request.mockResolvedValueOnce({ ok: false });
  decode.mockRejectedValueOnce(new Error("decode"));
  for (let n = 0; n < 3; n++) {
    feedback("hint", true);
    await flush();
  }
  expect(request).toHaveBeenCalledTimes(3);
  expect(decode).toHaveBeenCalledTimes(2);
  expect(start).toHaveBeenCalledOnce();
  stopAudio();
});
