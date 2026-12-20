import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import RabbitCompanion from "../media/RabbitCompanion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Stamp,
  Leaf,
  Pause,
  Play,
  SpeakerHigh,
  SpeakerSlash,
} from "@phosphor-icons/react";
import { Capacitor } from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
import {
  scenes,
  sceneTasks,
  type ParkEvent,
  type ParkSession,
  type SceneId,
} from "./contracts";
import type { Settings } from "../types";
import { characters } from "../data/content";
import { CharacterPicture } from "../components/CharacterPicture";
import { Dialog } from "../components/Dialog";
import {
  feedback,
  speakCharacter,
  speakGuide,
  speakStory,
  stopAudio,
} from "../media/audioEngine";
import { ParkGame } from "./engine/ParkGame";
import "./WorldActivity.css";
import "../components/ChapterSeal.css";

type Props = {
  session: ParkSession;
  settings: Settings & { enableSfx?: boolean };
  onEvent: (event: ParkEvent) => void;
  onExit: () => void;
  onToggleSound?: () => void;
  sceneId?: SceneId;
};

export function WorldActivity({
  session,
  settings,
  onEvent,
  onExit,
  onToggleSound,
  sceneId = "park",
}: Props) {
  const scene = scenes[sceneId];
  const tasks = useMemo(() => sceneTasks(sceneId), [sceneId]);
  const task = tasks[session.taskIndex];
  const item = characters.find(
    (character) => character.id === task.characterId,
  )!;
  const [paused, setPaused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [breakDue, setBreakDue] = useState(false);
  const [notice, setNotice] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const request = useRef(0);
  const elapsed = useRef(0);
  const eventHandler = useRef(onEvent);
  eventHandler.current = onEvent;
  const pausedRef = useRef(false);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  const options = useMemo(() => {
    const alternative =
      task.alternative ??
      tasks[(session.taskIndex + 1) % tasks.length]?.characterId;
    const distractor = characters.find(
      (character) => character.id === alternative,
    );
    const choices =
      distractor && distractor.id !== item.id ? [item, distractor] : [item];
    return Math.random() < 0.5 ? choices : choices.reverse();
  }, [item, task.alternative, tasks, session.taskIndex]);

  const cancelAudio = useCallback(() => {
    request.current += 1;
    stopAudio();
    setAudioBusy(false);
  }, []);
  const previousPhase = useRef(session.phase);
  useEffect(() => {
    if (previousPhase.current === "reward" && session.phase === "complete")
      feedback("stamp", settings.sound && !!settings.enableSfx);
    previousPhase.current = session.phase;
  }, [session.phase, settings.sound, settings.enableSfx]);
  const pause = useCallback(() => {
    pausedRef.current = true;
    cancelAudio();
    eventHandler.current({ type: "cancel-audio" });
    setPaused(true);
  }, [cancelAudio]);

  useLayoutEffect(() => {
    cancelAudio();
    setNotice("");
    setShowHint(false);
    if (session.phase === "quiz") {
      eventHandler.current({ type: "cancel-audio" });
      if (!settings.sound) eventHandler.current({ type: "help" });
    }
    return () => {
      request.current += 1;
      stopAudio();
    };
  }, [session.phase, session.taskIndex, settings.sound, cancelAudio]);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const changed = () => setReducedMotion(media?.matches ?? false);
    media?.addEventListener("change", changed);
    return () => media?.removeEventListener("change", changed);
  }, []);

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") pause();
    };
    document.addEventListener("visibilitychange", hidden);
    let disposed = false;
    let remove: (() => Promise<void>) | undefined;
    if (Capacitor.isNativePlatform()) {
      void NativeApp.addListener("appStateChange", ({ isActive }) => {
        if (!isActive) pause();
      })
        .then((handle) => {
          if (disposed) void handle.remove();
          else remove = () => handle.remove();
        })
        .catch(() => {
          /* 网页 visibilitychange 仍可作为暂停入口。 */
        });
    }
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", hidden);
      void remove?.();
    };
  }, [pause]);

  useEffect(() => {
    if (
      paused ||
      session.phase === "intro" ||
      session.phase === "complete" ||
      breakDue
    )
      return;
    const timer = window.setInterval(() => {
      elapsed.current += 1000;
      if (elapsed.current >= settings.sessionMinutes * 60_000) {
        setBreakDue(true);
        pause();
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [paused, session.phase, settings.sessionMinutes, breakDue, pause]);

  async function play(explanation = false) {
    if (pausedRef.current) return;
    cancelAudio();
    if (session.phase === "quiz") onEvent({ type: "cancel-audio" });
    if (explanation && session.phase === "quiz") {
      onEvent({ type: "help" });
      setShowHint(true);
    }
    if (!settings.sound) {
      if (session.phase === "quiz") onEvent({ type: "help" });
      setNotice(`声音关着，请和家人一起读：${item.char}。`);
      return;
    }
    const token = ++request.current;
    setAudioBusy(true);
    setNotice("");
    let played = false;
    try {
      played = await (explanation
        ? speakStory(item.id)
        : speakCharacter(item.id));
    } catch {
      played = false;
    }
    if (request.current !== token || pausedRef.current) return;
    setAudioBusy(false);
    if (played) {
      if (session.phase === "quiz" && !explanation) onEvent({ type: "heard" });
      setNotice(
        session.phase === "quiz"
          ? "听到了，选一个字吧。"
          : "再听一次，也可以慢慢读。",
      );
    } else {
      if (session.phase === "quiz") onEvent({ type: "help" });
      setNotice(`声音暂时放不了，请和家人一起读：${item.char}。`);
    }
  }

  function send(event: ParkEvent) {
    if (pausedRef.current) return;
    cancelAudio();
    onEvent(event);
  }
  function leave() {
    cancelAudio();
    onEvent({ type: "cancel-audio" });
    onExit();
  }
  function hint() {
    if (pausedRef.current) return;
    onEvent({ type: "help" });
    setShowHint(true);
  }
  function resume() {
    pausedRef.current = false;
    setPaused(false);
    if (breakDue) {
      elapsed.current = 0;
      setBreakDue(false);
    }
  }
  async function guide() {
    if (pausedRef.current) return;
    cancelAudio();
    if (!settings.sound) {
      setNotice("声音关着，可以请家人读一读任务。");
      return;
    }
    const token = ++request.current;
    const id = session.phase === "intro" ? scene.introGuide : task.guide;
    let played = false;
    try {
      played = await speakGuide(id);
    } catch {
      played = false;
    }
    if (request.current === token && !played)
      setNotice("声音暂时放不了，可以请家人读一读任务。");
  }

  const inScene = ["intro", "explore", "reward", "complete"].includes(
    session.phase,
  );
  return (
    <main className="world-activity" aria-label={scene.name}>
      <header className="world-toolbar">
        <button className="world-back" onClick={leave}>
          <ArrowLeft size={21} />
          先休息
        </button>
        <div className="world-location">
          <Leaf size={18} weight="fill" />
          <span>{scene.name}</span>
          <span className="world-location-divider">/</span>
          <span>{scene.entry}</span>
        </div>
        <div className="world-toolbar-actions">
          {onToggleSound && (
            <button
              className="world-pause"
              aria-label={settings.sound ? "关闭声音" : "开启声音"}
              onClick={onToggleSound}
            >
              {settings.sound ? (
                <SpeakerHigh size={21} />
              ) : (
                <SpeakerSlash size={21} />
              )}
            </button>
          )}
          <button className="world-pause" aria-label="暂停" onClick={pause}>
            <Pause size={21} weight="fill" />
          </button>
        </div>
      </header>
      <div
        className="world-progress"
        aria-label={`旅程进度：${session.phase === "complete" || session.phase === "reward" ? tasks.length : session.taskIndex} / ${tasks.length}`}
      >
        {tasks.map((_, index) => (
          <span
            key={index}
            className={
              index < session.taskIndex ||
              ["reward", "complete"].includes(session.phase)
                ? "is-finished"
                : index === session.taskIndex
                  ? "is-current"
                  : ""
            }
          >
            {index < session.taskIndex ||
            ["reward", "complete"].includes(session.phase) ? (
              <Check size={15} />
            ) : (
              index + 1
            )}
          </span>
        ))}
        <small>慢慢来，一起发现</small>
      </div>

      <div className={`world-content world-phase-${session.phase}`}>
        {session.phase === "explore" && (
          <section className="world-task-dock" aria-label="当前任务">
            <span className="world-step-number">{session.taskIndex + 1}</span>
            <div>
              <h1>{task.title}</h1>
              <p>{task.instruction}</p>
            </div>
            <button
              className="world-task-voice"
              aria-label="听任务"
              onClick={() => void guide()}
            >
              <SpeakerHigh size={26} weight="duotone" />
            </button>
          </section>
        )}
        {inScene && (
          <div
            className="world-playfield"
            aria-hidden={
              session.phase !== "explore" || paused ? true : undefined
            }
          >
            <ParkGame
              sceneId={sceneId}
              task={task.id}
              completed={
                session.phase === "reward" || session.phase === "complete"
              }
              paused={paused || session.phase !== "explore"}
              reducedMotion={reducedMotion}
              onAction={(action) => {
                if (!pausedRef.current) onEvent({ type: "act", action });
              }}
            />
          </div>
        )}

        {session.phase === "intro" && (
          <section className="world-intro world-story-panel">
            <span className="world-kicker">小兔的探险日记</span>
            <h1>{scene.intro}</h1>
            <p>{scene.summary}</p>
            <button
              className="button primary"
              onClick={() => send({ type: "start" })}
            >
              一起出发
              <ArrowRight size={22} />
            </button>
            <button
              className="text-button world-guide"
              onClick={() => void guide()}
            >
              <SpeakerHigh size={19} />
              听怎么玩
            </button>
            <span className="world-duration">
              约 3–5 分钟 · {tasks.length} 个汉字朋友
            </span>
          </section>
        )}

        {session.phase === "card" && (
          <section className="world-word-card">
            <span className="world-kicker">看，小小的发现</span>
            <div className="world-discovery">
              <div className="world-letter">
                {item.char}
                {settings.pinyin && <small>{item.pinyin}</small>}
              </div>
              <div className="world-picture">
                <CharacterPicture item={item} />
              </div>
            </div>
            <h1>{task.completion}</h1>
            <p>{item.meaning}</p>
            <div className="world-card-actions">
              <button className="button secondary" onClick={() => void play()}>
                <SpeakerHigh size={22} />
                听一听
              </button>
              <button
                className="button primary"
                onClick={() => send({ type: "quiz" })}
              >
                认一认这个字
                <ArrowRight size={21} />
              </button>
            </div>
            <p className="world-notice" role="status">
              {notice}
            </p>
          </section>
        )}

        {session.phase === "quiz" && (
          <section className="world-quiz" aria-label="听音认字">
            <span className="world-kicker">把小发现记在心里</span>
            <h1>听一听，选一个字。</h1>
            <p>点小喇叭，再选你听到的字。</p>
            <button
              className="world-listen"
              aria-label="听题目"
              disabled={paused || session.answered}
              onClick={() => void play()}
            >
              <SpeakerHigh size={34} weight="duotone" />
              <span>{audioBusy ? "正在播放…" : "听题目"}</span>
            </button>
            <div className="world-answers">
              {options.map((option) => (
                <button
                  key={option.id}
                  className={`world-answer ${session.answered && option.id === item.id ? "is-correct" : ""}`}
                  aria-label={`选字${option.char}`}
                  disabled={paused || session.answered}
                  onClick={() => send({ type: "answer", id: option.id })}
                >
                  {option.char}
                  {session.answered && option.id === item.id && (
                    <Check size={24} />
                  )}
                </button>
              ))}
            </div>
            <div className="world-quiz-feedback" role="status">
              {session.answered ? (
                <p>找到啦，继续和小兔一起玩。</p>
              ) : session.retried ? (
                <p>再听一听，慢慢找。可以请家人帮忙。</p>
              ) : (
                <p>
                  {notice ||
                    (!settings.sound
                      ? `声音关着，请和家人一起读：${item.char}。`
                      : "听不清楚，可以再听一次。")}
                </p>
              )}
            </div>
            {showHint && (
              <div className="world-hint">
                <CharacterPicture item={item} />
                <span>
                  和家人一起读：<strong>{item.char}</strong>，{item.word}。
                </span>
              </div>
            )}
            {session.answered ? (
              <button
                className="button primary"
                onClick={() => send({ type: "next" })}
              >
                继续探险
                <ArrowRight size={21} />
              </button>
            ) : (
              <button className="text-button" onClick={hint}>
                请小兔帮帮忙
              </button>
            )}
          </section>
        )}

        {(session.phase === "reward" || session.phase === "complete") && (
          <section className="world-reward world-story-panel">
            <div className="world-reward-flower">
              <RabbitCompanion
                mood={session.phase === "reward" ? "happy" : "wave"}
                paused={paused}
                reducedMotion={reducedMotion}
              />
            </div>
            {session.phase === "complete" ? (
              <span className={`passport-mark${pressed ? " fresh-imprint" : ""}`}>
                {scene.name} · 已盖章
              </span>
            ) : (
              <span className="world-kicker">{scene.kicker}</span>
            )}
            <h1>
              {session.phase === "reward" ? scene.reward : scene.complete}
            </h1>
            <p>{scene.ending}</p>
            <div className="world-keepsakes" aria-label="今天遇见的汉字">
              {tasks.map((entry, index) => (
                <span key={entry.id}>
                  {characters.find(
                    (character) => character.id === entry.characterId,
                  )?.char ?? entry.characterId}
                  {index < tasks.length - 1 ? " · " : ""}
                </span>
              ))}
            </div>
            {session.phase === "reward" ? (
              <button
                className="button primary"
                onClick={() => {
                  setPressed(true);
                  send({ type: "claim" });
                }}
              >
                {scene.claim}
                <Stamp size={22} />
              </button>
            ) : (
              <>
                <button className="button primary" onClick={leave}>
                  玩好了
                  <Check size={21} />
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    elapsed.current = 0;
                    setBreakDue(false);
                    send({ type: "restart" });
                  }}
                >
                  {scene.again}
                </button>
              </>
            )}
          </section>
        )}
      </div>
      <div className="world-footer-note" role="status">
        <Leaf size={17} />
        <span>{inScene && notice ? notice : scene.description}</span>
      </div>

      {paused && (
        <Dialog
          title={breakDue ? "小眼睛，休息一下吧。" : "小兔在这里等你。"}
          onClose={resume}
          className="world-pause-dialog"
        >
          <div className="world-pause-body">
            <Leaf size={40} weight="duotone" />
            <p>
              {breakDue
                ? "已经玩了一会儿，可以和家人看看远处。"
                : "刚才的发现都记着，准备好再继续。"}
            </p>
            <button className="button primary" onClick={resume}>
              <Play size={20} weight="fill" />
              继续玩
            </button>
            <button className="text-button" onClick={leave}>
              先休息，回到刚才的页面
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
