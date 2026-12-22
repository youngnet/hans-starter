import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle,
  LockKey,
  MusicNotes,
  Pause,
  Play,
  SpeakerHigh,
  Sparkle,
} from "@phosphor-icons/react";
import type { LearningState, ThemeId } from "../../types";
import { characters, themes } from "../../data/content";
import rhymes from "../../data/rhymes.json";
import { useFreePlay } from "../../app/ActivityControls";
import { Dialog } from "../../components/Dialog";
import {
  currentPlayback,
  observePlayback,
  speakRhyme,
  stopAudio,
} from "../../media/audioEngine";
import RabbitCompanion from "../../media/RabbitCompanion";
import "./radio.css";

type Rhyme = { id: ThemeId; title: string; lines: string[] };
const rhymeData = rhymes as Rhyme[];
const themeLabels: Record<ThemeId, string> = {
  park: "公园",
  animals: "动物",
  body: "身体",
  family: "家人",
  numbers: "数字",
  weather: "四季",
  food: "食物",
  home: "物品",
  actions: "动作",
  opposites: "比一比",
};

export default function Radio({
  state,
  sound,
}: {
  state: LearningState;
  sound: boolean;
}) {
  const [selected, setSelected] = useState<Rhyme | null>(null);
  const [line, setLine] = useState<number | null>(null);
  useFreePlay(line !== null, () => stopPlayback("先休息一下，回来可以再听"));
  const [error, setError] = useState("");
  const [paused, setPaused] = useState<number | null>(null);
  const activePlaybackId = useRef<number | null>(null);
  const cards = useMemo(
    () =>
      themes.map((theme) => {
        const items = characters.filter((c) => c.theme === theme.id);
        const missing = items.filter(
          (c) => state.progress[c.id]?.completedAt === undefined,
        ).length;
        return {
          ...rhymeData.find((rhyme) => rhyme.id === theme.id)!,
          missing,
          unlocked: state.badges[`theme-${theme.id}`]?.tier === 3,
        };
      }),
    [state],
  );

  function stopPlayback(message = "") {
    const own = activePlaybackId.current === currentPlayback();
    activePlaybackId.current = null;
    if (own) stopAudio();
    setLine(null);
    setError(message);
  }

  useEffect(() => {
    const unsubscribe = observePlayback(() => {
      if (
        activePlaybackId.current !== null &&
        activePlaybackId.current !== currentPlayback()
      ) {
        stopPlayback("声音被打断了，再试一次吧");
      }
    });
    const onPageHide = () => {
      if (activePlaybackId.current !== null)
        stopPlayback("先休息一下，回来可以再听");
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onPageHide();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      if (activePlaybackId.current === currentPlayback()) stopAudio();
      activePlaybackId.current = null;
    };
  }, []);

  useEffect(() => {
    if (!sound && activePlaybackId.current !== null) stopPlayback("声音已关闭");
  }, [sound]);

  function play() {
    if (!selected) return;
    if (!sound) return setError("静音陪读，请家长在工作台开启声音。");
    if (line !== null) {
      setPaused(line);
      stopPlayback();
      return;
    }
    const rhyme = selected;
    setPaused(null);
    setError("");
    function playLine(index: number) {
      activePlaybackId.current = null;
      if (index >= rhyme.lines.length) {
        setLine(null);
        return;
      }
      setLine(index);
      const isCurrent = () =>
        activePlaybackId.current === id && currentPlayback() === id;
      const fail = () => {
        if (isCurrent()) stopPlayback("这次没听清，再试一次吧");
      };
      const started = speakRhyme(
        rhyme.id,
        index,
        () => {
          if (isCurrent()) playLine(index + 1);
        },
        fail,
      );
      const id = currentPlayback();
      activePlaybackId.current = id;
      void started.then((ok) => {
        if (!ok) fail();
      }, fail);
    }
    playLine(paused ?? 0);
  }

  function close() {
    stopPlayback();
    setPaused(null);
    setSelected(null);
  }

  return (
    <section className="rhythm-radio" aria-labelledby="rhythm-radio-title">
      <div className="rhythm-radio-intro">
        <div className="rhythm-radio-mascot" aria-hidden="true">
          <RabbitCompanion mood="wave" />
          <MusicNotes size={19} weight="fill" />
        </div>
        <div>
          <p className="rhythm-radio-kicker">集齐一册，听一首</p>
          <h2 id="rhythm-radio-title" tabIndex={-1}>
            小兔留声机
          </h2>
          <p>集齐一个主题的字，就能听小兔和姐姐念儿歌。</p>
        </div>
        <Sparkle className="rhythm-radio-sparkle" size={24} weight="fill" />
      </div>
      <div className="rhythm-radio-grid">
        {cards.map((card) => {
          const status =
            themeLabels[card.id] +
            " · " +
            (card.unlocked ? "已集齐" : "还差 " + card.missing + " 个");
          return (
            <button
              type="button"
              key={card.id}
              className={`rhythm-radio-card${card.unlocked ? " is-unlocked" : ""}`}
              disabled={!card.unlocked}
              aria-label={`${themeLabels[card.id]}主题：${card.title}${
                card.unlocked ? "，可播放童谣" : "，未解锁"
              }`}
              onClick={() => setSelected(card)}
            >
              <span className="rhythm-radio-card-icon" aria-hidden="true">
                {card.unlocked ? (
                  <SpeakerHigh size={22} weight="fill" />
                ) : (
                  <LockKey size={21} weight="duotone" />
                )}
              </span>
              <span className="rhythm-radio-card-copy">
                <strong>{card.title}</strong>
                <span>{status}</span>
              </span>
              {card.unlocked && (
                <CheckCircle
                  className="rhythm-radio-check"
                  size={19}
                  weight="fill"
                />
              )}
            </button>
          );
        })}
      </div>
      {selected && (
        <Dialog
          title={selected.title}
          onClose={close}
          className="rhythm-radio-dialog"
        >
          <div className="rhythm-radio-player">
            <div className="rhythm-radio-player-art" aria-hidden="true">
              <RabbitCompanion mood={line !== null ? "happy" : "idle"} />
              <MusicNotes size={28} weight="fill" />
            </div>
            <p className="rhythm-radio-player-note">小兔和姐姐轮流念</p>
            <ol className="rhythm-radio-lines" aria-label="童谣歌词">
              {selected.lines.map((text, index) => (
                <li
                  className={line === index ? "is-speaking" : ""}
                  key={`${index}-${text}`}
                >
                  <span>{index % 2 === 0 ? "小兔" : "姐姐"}</span>
                  {text}
                </li>
              ))}
            </ol>
            {error && (
              <p className="rhythm-radio-error" role="status">
                {error}
              </p>
            )}
            <button
              type="button"
              className="button primary rhythm-radio-play"
              onClick={play}
            >
              {line !== null ? (
                <Pause size={21} />
              ) : (
                <Play size={21} weight="fill" />
              )}
              {!sound
                ? "静音陪读"
                : line !== null
                  ? "暂停童谣"
                  : paused !== null
                    ? "继续听"
                    : "播放童谣"}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
