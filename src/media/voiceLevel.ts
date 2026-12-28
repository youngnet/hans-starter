type ListenResult =
  | "heard"
  | "quiet"
  | "denied"
  | "unavailable"
  | "cancelled"
  | "timeout";

// 无法检查既有授权的平台保持自读，儿童页不尝试用采集来探测权限。
export async function microphoneGranted() {
  try {
    const status = await navigator.permissions.query({
      name: "microphone" as PermissionName,
    });
    return status.state === "granted";
  } catch {
    return false;
  }
}

// 只连接到分析器，不连接扬声器。每次采样复用同一块缓冲区，仅向界面提供音量。
export function listenForVoice(
  signal: AbortSignal,
  onLevel: (level: number) => void,
): Promise<ListenResult> {
  if (signal.aborted) return Promise.resolve("cancelled");
  if (
    !navigator.mediaDevices?.getUserMedia ||
    typeof AudioContext === "undefined"
  )
    return Promise.resolve("unavailable");
  return new Promise((resolve) => {
    let finished = false;
    let context: AudioContext | undefined;
    let source: MediaStreamAudioSourceNode | undefined;
    let analyser: AnalyserNode | undefined;
    let stream: MediaStream | undefined;
    let sampleTimer: number | undefined;
    let deadline = window.setTimeout(() => finish("timeout"), 20000);
    const cancel = () => finish("cancelled");
    const lost = () => finish("unavailable");
    function finish(result: ListenResult) {
      if (finished) return;
      finished = true;
      window.clearTimeout(deadline);
      window.clearInterval(sampleTimer);
      signal.removeEventListener("abort", cancel);
      for (const track of stream?.getTracks() ?? []) {
        track.removeEventListener("ended", lost);
        track.stop();
      }
      source?.disconnect();
      analyser?.disconnect();
      void context?.close().catch(() => {});
      resolve(result);
    }
    signal.addEventListener("abort", cancel, { once: true });
    async function start() {
      // 保留点击手势，移动端需要在用户操作中创建和唤醒音频上下文。
      context = new AudioContext();
      const ready =
        context.state === "suspended" ? context.resume() : Promise.resolve();
      const permission = navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((input) => {
          // 系统权限弹窗不能用 AbortSignal 关闭，迟到的授权不能留下采集中的音轨。
          if (finished) {
            input.getTracks().forEach((track) => track.stop());
            return;
          }
          stream = input;
          const [track] = input.getAudioTracks();
          if (!track || track.readyState === "ended") {
            lost();
            return;
          }
          track.addEventListener("ended", lost, { once: true });
        });
      await Promise.all([ready, permission]);
      if (finished || !stream) return;
      source = context.createMediaStreamSource(stream);
      const meter = context.createAnalyser();
      analyser = meter;
      meter.fftSize = 1024;
      source.connect(meter);
      const data = new Float32Array(meter.fftSize);
      window.clearTimeout(deadline);
      deadline = window.setTimeout(() => finish("quiet"), 7000);
      const baseline: number[] = [];
      let floor = 0;
      let voiced = 0;
      sampleTimer = window.setInterval(() => {
        if (finished) return;
        try {
          meter.getFloatTimeDomainData(data);
        } catch {
          lost();
          return;
        }
        let energy = 0;
        for (const value of data) energy += value * value;
        const rms = Math.sqrt(energy / data.length);
        // 先留约 250ms 给示范音消退，用较低的四分位估计环境底噪。
        if (baseline.length < 8) {
          baseline.push(rms);
          if (baseline.length === 8) {
            floor = baseline.sort((a, b) => a - b)[2];
            onLevel(0);
          }
          return;
        }
        if (rms < floor) floor += 0.25 * (rms - floor);
        const threshold = Math.max(0.012, floor * 2.6);
        // 过滤一次碰触或拍手的尖峰，允许一个音节中有短暂间断。
        voiced = rms >= threshold ? voiced + 1 : Math.max(0, voiced - 2);
        onLevel(Math.min(1, Math.max(0, (rms - floor) / (threshold * 1.7))));
        if (voiced >= 6) finish("heard");
      }, 32);
    }
    void start().catch((error) =>
      finish(
        ["NotAllowedError", "SecurityError"].includes(error?.name)
          ? "denied"
          : "unavailable",
      ),
    );
  });
}
