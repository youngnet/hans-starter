import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRabbitHelp } from "../activities/useRabbitHelp";
import { WorldQuestion } from "./WorldQuestion";
import RabbitCompanion from "../media/RabbitCompanion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Stamp,
  Leaf,
  Pause,
  SpeakerHigh,
} from "@phosphor-icons/react";
import {
  scenes,
  sceneTasks,
  type ParkEvent,
  type ParkSession,
  type SceneId,
} from "./contracts";
import type { Settings } from "../types";
import { byId } from "../domain/curriculum";
import { CharacterPicture } from "../components/CharacterPicture";
import { RewardBurst } from "../components/RewardBurst";
import { PauseDialog, useActivity } from "../app/ActivityControls";
import {
  feedback,
  speakCharacter,
  speakGuide,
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
  sceneId?: SceneId;
  allowReplay?: boolean;
};

export function WorldActivity({
  session,
  settings,
  onEvent,
  onExit,
  sceneId = "park",
  allowReplay = true,
}: Props) {
  const scene = scenes[sceneId];
  const tasks = useMemo(() => sceneTasks(sceneId), [sceneId]);
  const task = tasks[session.taskIndex];
  const item = byId.get(task.characterId)!;
  const [paused, setPaused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [notice, setNotice] = useState("");
  const questionHelp = useRef<(() => void) | null>(null);
  const [moving, setMoving] = useState(false);
  const request = useRef(0);
  const eventHandler = useRef(onEvent);
  eventHandler.current = onEvent;
  const pausedRef = useRef(false);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  const alternative = byId.get(
    task.alternative ??
      tasks[(session.taskIndex + 1) % tasks.length].characterId,
  )!;
  const phase = session.phase;
  const help = useRabbitHelp({
    active: !paused && !moving && phase !== "quiz",
    action: phase + session.taskIndex,
    onHelp(level, requested) {
      if (level === 2 || requested) void guide();
    },
  });
  const focus =
    "button primary" +
    (help.level || !settings.sound ? " rabbit-focus" : "") +
    (help.level >= 2 ? " rabbit-point" : "");

  const cancelAudio = useCallback(() => {
    request.current += 1;
    stopAudio();
  }, []);
  const previousPhase = useRef(session.phase);
  useEffect(() => {
    if (previousPhase.current === "quiz" && session.phase === "reward")
      feedback("done", settings.sound && !!settings.enableSfx);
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
    setNotice("");
    setMoving(false);
    if (!paused && phase !== "quiz" && settings.sound) void guide();
    return () => {
      request.current++;
      stopAudio();
    };
  }, [phase, session.taskIndex, paused, settings.sound]);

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
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [pause]);

  const home = useActivity(paused, pause);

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
  function resume() {
    pausedRef.current = false;
    setPaused(false);
  }
  async function guide() {
    if (
      pausedRef.current ||
      !settings.sound ||
      phase === "reward" ||
      phase === "complete" ||
      phase === "quiz"
    )
      return;
    const token = ++request.current;
    const played = await (
      phase === "card"
        ? speakCharacter(item.id)
        : speakGuide(phase === "intro" ? scene.introGuide : task.guide)
    ).catch(() => false);
    if (request.current === token && !played)
      setNotice("看亮起来的地方，点一点。");
  }
  function askRabbit() {
    if (phase === "quiz") questionHelp.current?.();
    else help.request();
  }
  function replay() {
    help.reset();
    if (settings.sound) void guide();
    else help.request();
  }

  const rewarding = session.phase === "reward" || session.phase === "complete";
  const inScene =
    rewarding || session.phase === "intro" || session.phase === "explore";
  return (
    <main className="world-activity" aria-label={scene.name}>
      <header className="world-toolbar">
        <button className="world-back" aria-label="返回花园" onClick={pause}>
          <ArrowLeft size={21} />
        </button>
        <button
          className="world-location"
          aria-label="小兔帮忙"
          onClick={askRabbit}
        >
          <RabbitCompanion
            className="world-helper"
            mood={help.level ? "wave" : "idle"}
            paused={paused}
          />
          <span>{scene.name}</span>
          <span className="world-location-divider">/</span>
          <span>{scene.entry}</span>
        </button>
        <div className="world-toolbar-actions">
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
              onClick={replay}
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
              helpLevel={help.level}
              onMove={(active) => {
                help.reset();
                setMoving(active);
              }}
              onHelp={askRabbit}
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
            <button className={focus} onClick={() => send({ type: "start" })}>
              一起出发
              <ArrowRight size={22} />
            </button>
            <button className="text-button world-guide" onClick={replay}>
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
              <button className="button secondary" onClick={replay}>
                <SpeakerHigh size={22} />
                听一听
              </button>
              <button className={focus} onClick={() => send({ type: "quiz" })}>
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
          <WorldQuestion
            key={task.id}
            item={item}
            alternative={alternative}
            paused={paused}
            session={session}
            sound={settings.sound}
            effects={settings.sound && !!settings.enableSfx}
            helpButton={questionHelp}
            send={onEvent}
          />
        )}

        {rewarding && (
          <section className="world-reward world-story-panel">
            <div className="world-reward-flower">
              {session.phase === "reward" && <RewardBurst />}
              <RabbitCompanion
                mood={session.phase === "reward" ? "happy" : "wave"}
                paused={paused}
                reducedMotion={reducedMotion}
              />
            </div>
            {session.phase === "complete" ? (
              <h1 className={`passport-mark${pressed ? " fresh-imprint" : ""}`}>
                {scene.name} · 已盖章
              </h1>
            ) : (
              <h1>{scene.reward}</h1>
            )}
            <div className="world-keepsakes" aria-label="今天遇见的汉字">
              {tasks.map((entry) => (
                <span key={entry.id}>
                  {byId.get(entry.characterId)?.char ?? entry.characterId}
                </span>
              ))}
            </div>
            {session.phase === "reward" ? (
              <button
                className={focus}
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
                <button className={focus} onClick={leave}>
                  玩好了
                  <Check size={21} />
                </button>
                {allowReplay && (
                  <button
                    className="text-button"
                    onClick={() => {
                      send({ type: "restart" });
                    }}
                  >
                    {scene.again}
                  </button>
                )}
              </>
            )}
          </section>
        )}
      </div>
      {!rewarding && (
        <div className="world-footer-note" role="status">
          <Leaf size={17} />
          <span>{inScene && notice ? notice : scene.description}</span>
        </div>
      )}

      {paused && (
        <PauseDialog
          sound={settings.sound}
          resume={resume}
          exit={home ?? leave}
        />
      )}
    </main>
  );
}
