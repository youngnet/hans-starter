import { Capacitor } from "@capacitor/core";
import { clips, revision } from "../data/sfx.json";

const sounds = {
  bird: "bird",
  tap: "wood",
  next: "note",
  back: "close",
  pause: "close",
  resume: "flourish",
  hint: "bell",
  retry: "thud",
  drop: "pop",
  pick: "beads",
  match: "coin",
  stroke: "rustle",
  trace: "chime",
  bloom: "bubble",
  word: "beads",
  correct: "bell",
  sentence: "flourish",
  turn: "page",
  wind: "cloth",
  water: "water",
  badge: "treasure",
  done: "chime",
  stamp: "stamp",
  letter: "letter",
  ribbon: "ribbon",
} as const satisfies Record<string, keyof typeof clips>;

export type Cue = keyof typeof sounds;
let context: AudioContext | undefined;
let samples: Promise<AudioBuffer> | undefined;
let playing: AudioBufferSourceNode | undefined;
let generation = 0;

async function load(ctx: AudioContext) {
  const response = await fetch("/sfx/garden.wav?v=" + revision);
  if (!response.ok) throw new Error("无法读取互动音效");
  return ctx.decodeAudioData(await response.arrayBuffer());
}

async function prepare() {
  const ctx = (context ??= new AudioContext());
  const ready = ctx.state === "suspended" ? ctx.resume() : undefined;
  samples ??= load(ctx).catch((error) => {
    samples = undefined;
    throw error;
  });
  const [buffer] = await Promise.all([samples, ready]);
  return { ctx, buffer };
}

// 在真实手势中唤醒 Web Audio，不抢占播放器或触发触觉。
export function warmEffects() {
  if (typeof AudioContext !== "undefined")
    void prepare().catch(() => undefined);
}

export function stopEffects() {
  generation++;
  playing?.stop();
  playing = undefined;
}

async function play(cue: Cue) {
  const id = ++generation;
  const requested = performance.now();
  const { ctx, buffer } = await prepare();
  // 首次解码或系统恢复音频可能晚于下一次交互。
  if (generation !== id || performance.now() - requested > 350) return;
  const [offset, length] = clips[sounds[cue]];
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.onended = () => {
    source.disconnect();
    if (playing === source) playing = undefined;
  };
  playing?.stop();
  source.start(0, offset / 1000, length / 1000);
  playing = source;
}

export function feedback(cue: Cue, enabled: boolean) {
  if (!enabled) return;
  if (
    (cue === "stroke" ||
      cue === "match" ||
      cue === "drop" ||
      cue === "stamp") &&
    Capacitor.isNativePlatform()
  ) {
    void import("@capacitor/haptics")
      .then(({ Haptics, ImpactStyle }) =>
        Haptics.impact({ style: ImpactStyle.Light }),
      )
      .catch(() => undefined);
  }
  if (typeof AudioContext !== "undefined")
    void play(cue).catch(() => undefined);
}
