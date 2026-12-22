import { loadTimings } from "./timings";
import type { ThemeId } from "../types";
import type guides from "../data/guides.json";
import audioRevision from "../data/audio-revision.json";
import { stopEffects } from "./effects";
export { feedback, type Cue } from "./effects";

export type Timing = { text: string; startMs: number; endMs: number };
type PlaybackEvents = {
  onEnded?: () => void;
  onError?: () => void;
};
type Track = PlaybackEvents & {
  text: string;
  timings: Promise<Timing[]>;
  highlight: (index: number) => void;
};
let playing: HTMLAudioElement | undefined;
let playbackId = 0;
let cancelSequence: (() => void) | undefined;
let audibleId: number | null = null;
const observers = new Set<() => void>();
export function observePlayback(listener: () => void) {
  observers.add(listener);
  return () => {
    observers.delete(listener);
  };
}
export const audiblePlayback = () => audibleId;
function notifyPlayback(id: number | null, cancelled = false) {
  if (audibleId === id && !cancelled) return;
  audibleId = id;
  for (const fn of observers) fn();
}
export const currentPlayback = () => playbackId;
let detach: (() => void) | undefined;

export function characterAt(
  text: string,
  cues: Timing[],
  ms: number,
  duration: number,
) {
  if (ms < 0) return -1;
  // 旧 WAV 没有词边界。仅按当前录音的实际时长估算，不能作为校音数据。
  if (!cues.length)
    return duration > 0 && ms < duration
      ? Math.floor((ms / duration) * text.length)
      : -1;
  let offset = 0;
  for (const cue of cues) {
    if (ms < cue.startMs) break;
    const start = text.indexOf(cue.text, offset);
    if (start < 0) continue;
    if (ms < cue.endMs)
      return (
        start +
        Math.floor(
          ((ms - cue.startMs) * cue.text.length) / (cue.endMs - cue.startMs),
        )
      );
    offset = start + cue.text.length;
  }
  return -1;
}

export function stopAudio() {
  playbackId++;
  cancelSequence?.();
  cancelSequence = undefined;
  // 在 play() 尚未完成时也要通知被抢占的播放器。
  notifyPlayback(null, !!playing);
  const previous = playing;
  playing = undefined;
  detach?.();
  detach = undefined;
  if (previous) {
    previous.pause();
    previous.currentTime = 0;
  }
  stopEffects();
}

function playFile(name: string, track?: Track | PlaybackEvents) {
  stopAudio();
  return startFile(name, track);
}

export type SequenceTrack =
  | string
  | {
      name: string;
      events?: Track | PlaybackEvents;
      onStart?: () => void;
    };

// 返回值只证明最后一段（题目）已开始。前置引导失败仍尝试播题。
export function playSequence(
  tracks: SequenceTrack[],
  gapMs = 260,
): Promise<boolean> {
  stopAudio();
  const id = playbackId;
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    cancelSequence = () => {
      clearTimeout(timer);
      resolve(false);
    };
    function run(i: number) {
      if (id !== playbackId || !tracks[i]) return resolve(false);
      const entry = tracks[i];
      const { name, events, onStart } =
        typeof entry === "string" ? { name: entry } : entry;
      const last = i === tracks.length - 1;
      const advance = () => {
        if (!last && id === playbackId)
          timer = setTimeout(() => run(i + 1), gapMs);
      };
      const result = startFile(name, {
        ...events,
        onEnded() {
          events?.onEnded?.();
          advance();
        },
        onError() {
          events?.onError?.();
          advance();
        },
      });
      result.then((ok) => {
        if (id !== playbackId) return;
        if (ok) onStart?.();
        if (last) {
          cancelSequence = undefined;
          resolve(ok);
        }
      });
    }
    run(0);
  });
}

async function startFile(
  name: string,
  track?: Track | PlaybackEvents,
): Promise<boolean> {
  const audio = new Audio(
    `/audio/${name}.${audioRevision.format}?v=${audioRevision.revision}`,
  );
  playing = audio;
  const finish = () => {
    if (playing !== audio) return;
    notifyPlayback(null);
    const completed = audio.ended && !audio.error;
    // 正常结束或加载失败不应递增取消序号，否则听音题会忽略本次结果。
    playing = undefined;
    detach?.();
    detach = undefined;
    if (completed) track?.onEnded?.();
    else track?.onError?.();
  };
  audio.onended = finish;

  try {
    await audio.play();
    if (playing !== audio) return true;
    notifyPlayback(playbackId);
    audio.onerror = finish;
    if (track && "timings" in track && playing === audio) {
      const boundaries = await track.timings;
      if (playing !== audio) return true;
      let frame = 0;
      let current = -1;
      const tick = () => {
        if (playing !== audio) return;
        if (audio.ended || audio.error) {
          finish();
          return;
        }
        const index = characterAt(
          track.text,
          boundaries,
          audio.currentTime * 1000,
          audio.duration * 1000,
        );
        if (index !== current) track.highlight((current = index));
        frame = requestAnimationFrame(tick);
      };
      detach = () => {
        cancelAnimationFrame(frame);
        track.highlight(-1);
      };
      tick();
    }
    return true;
  } catch {
    // 切换、静音或退出主动取消旧请求时，不显示过期的播放失败提示。
    if (playing !== audio) return true;
    finish();
    return false;
  }
}

export function speakRhyme(
  id: ThemeId,
  line: number,
  onEnded: () => void,
  onError: () => void,
) {
  return playFile(`rhymes/${encodeURIComponent(id)}-${line}`, {
    onEnded,
    onError,
  });
}

export function speakBookPage(
  id: string,
  page: number,
  text: string,
  highlight: Track["highlight"],
  onEnded: () => void,
) {
  const key = "books/" + encodeURIComponent(id) + "-" + page;
  const timings = loadTimings("books", id, key);
  return playFile(key, { text, timings, highlight, onEnded });
}
export function speakBookLetter(char: string, reading?: string) {
  if (!/^\p{Script=Han}$/u.test(char)) return Promise.resolve(false);
  return playFile(
    reading && /^[a-z0-9]+$/.test(reading)
      ? "readings/" + reading
      : "letters/" + char.codePointAt(0),
  );
}

export const speakCharacter = (id: string) => playFile(encodeURIComponent(id));
export const speakStory = (id: string) =>
  playFile("stories/" + encodeURIComponent(id));
export const speakGuide = (id: keyof typeof guides) => playFile("guides/" + id);
export const speakWord = (id: string, index: number) =>
  playFile(`words/${encodeURIComponent(id)}-${index}`);
export function speakExploration(
  id: string,
  theme: ThemeId,
  track: Omit<Track, "timings">,
  before: SequenceTrack[] = [],
) {
  const key = "sentences/" + encodeURIComponent(id);
  const events = { ...track, timings: loadTimings("sentences", theme, key) };
  return before.length
    ? playSequence([...before, { name: key, events }])
    : playFile(key, events);
}
