import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, MoonStars, Pause, Play } from "@phosphor-icons/react";
import { books } from "../domain/books";
import rhymes from "../data/rhymes.json";
import { playSequence, stopAudio } from "../media/audioEngine";
import RabbitCompanion from "../media/RabbitCompanion";
import { PauseDialog, useActivity } from "./ActivityControls";
import type { AppSnapshot } from "../domain/storage";
import type { ThemeId } from "../types";

type Clip = { name: string; title: string; text: string; complete?: string };
function playlist(s: AppSnapshot, mode: "books" | "rhymes"): Clip[] {
  if (mode === "rhymes")
    return rhymes
      .filter((r) => s.learning.badges[`theme-${r.id as ThemeId}`]?.tier === 3)
      .flatMap((r) =>
        r.lines.map((text, i) => ({
          title: r.title,
          text,
          name: "rhymes/" + r.id + "-" + i,
        })),
      );
  return books
    .filter((b) => s.books[b.id])
    .flatMap((b) => [
      ...b.pages.map((page, i) => ({
        title: b.title,
        text: page.text,
        name: "books/" + b.id + "-" + i,
        complete: i === b.pages.length - 1 ? b.id : undefined,
      })),
      {
        title: b.title,
        text: "晚安，做个甜甜的梦。",
        name: "guides/goodnight",
      },
    ]);
}
export default function BedtimePlayer({
  snapshot,
  mode,
  onRead,
  onExit,
  stopAfterCurrent = false,
}: {
  stopAfterCurrent?: boolean;
  snapshot: AppSnapshot;
  mode: "books" | "rhymes";
  onRead: (id: string, page: number, finished: boolean) => void;
  onExit: () => void;
}) {
  const [clips] = useState(() => playlist(snapshot, mode));
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [confirming, confirm] = useState(false);
  const [failed, fail] = useState(false);
  const ask = useCallback(() => confirm(true), []);
  // 到时仍读完整本或整首，不重启当前片段。
  const clip =
    stopAfterCurrent &&
    index > 0 &&
    clips[index - 1].title !== clips[index]?.title
      ? undefined
      : clips[index];
  const { sound } = snapshot.settings;
  const home = useActivity(
    paused || confirming || !clip || !sound || failed,
    ask,
    () => setPaused(true),
  );
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) setPaused(true);
    };
    const hide = () => setPaused(true);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", hide);
    };
  }, []);
  useEffect(() => {
    if (paused || confirming || !clip || !sound || failed) return;
    void playSequence([
      {
        name: clip.name,
        events: {
          onEnded() {
            if (clip.complete) onRead(clip.complete, 0, true);
            setIndex((i) => i + 1);
          },
          onError() {
            fail(true);
          },
        },
      },
    ]);
    return stopAudio;
  }, [clip, paused, confirming, failed, onRead, sound]);
  return (
    <main className="bedtime-player">
      <button aria-label="返回花园" onClick={ask}>
        <ArrowLeft size={30} />
      </button>
      <MoonStars weight="duotone" size={58} />
      <RabbitCompanion mood="think" paused />
      <h1>{clip?.title ?? "晚安，做个好梦"}</h1>
      <p>{clip?.text}</p>
      {!clip ? (
        <button className="button secondary" onClick={home ?? onExit}>
          回花园
        </button>
      ) : !sound ? (
        <p>静音陪读，请家长在工作台开启声音。</p>
      ) : failed ? (
        <button className="button secondary" onClick={() => fail(false)}>
          再试一次
        </button>
      ) : (
        <button className="button secondary" onClick={() => setPaused(!paused)}>
          {paused ? <Play size={24} /> : <Pause size={24} />}
          {paused ? "继续听" : "暂停播放"}
        </button>
      )}
      {confirming && (
        <PauseDialog
          exit={home ?? onExit}
          resume={() => confirm(false)}
          sound={sound}
        />
      )}
    </main>
  );
}
