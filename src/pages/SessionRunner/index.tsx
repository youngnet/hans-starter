import {
  PauseDialog,
  useActivity,
  MutedNotice,
} from "../../app/ActivityControls";
import type { Accessory } from "../../domain/garden";
import { nextTwins, type TwinPair } from "../../domain/questions";
import TwinCard from "../../activities/TwinCard";
import SpeakAlong from "../../activities/SpeakAlong";
import {
  useCallback,
  useContext,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  House,
  Gift,
  Pause,
  SkipForward,
} from "@phosphor-icons/react";
import { motion, MotionConfig } from "motion/react";
import type { ActivityStepProps } from "../../activities/shared";
import { useRabbitHelp } from "../../activities/useRabbitHelp";
import Encounter from "./Encounter";
import { byId } from "../../domain/curriculum";
import type { DailyRound, RoundEvent } from "../../domain/daily";
import RabbitCompanion, { RabbitOutfit } from "../../media/RabbitCompanion";
import PictureMatch from "../../activities/PictureMatch";
import { AudioQuiz } from "../../activities/AudioQuiz";
import RadicalBuilder from "../../activities/RadicalBuilder";
import SentenceFill from "../../activities/SentenceFill";
import StrokeSandbox from "../../activities/StrokeSandbox/StrokeSandbox";
import type { Book } from "../../domain/books";
import { CompletionReward, RoundBadges } from "../../components/Celebration";
import { GrowthBed } from "../GardenHome/GrowthBed";
import { planSession } from "../../domain/session";
import type { Evidence } from "../../domain/scheduler";
import {
  feedback,
  playSequence,
  type SequenceTrack,
  speakGuide,
  stopAudio,
  type Cue,
} from "../../media/audioEngine";
import type {
  ActivityMode,
  ActivityGuide,
  BadgeId,
  CharacterData,
  LearningState,
  LearningOutcome,
  AppSettings,
} from "../../types";
import "./journey.css";

type Props = {
  items: CharacterData[];
  learning: LearningState;
  settings: AppSettings;
  onRecord: (id: string, result: LearningOutcome, evidence?: Evidence) => void;
  onStrokeComplete: (id: string) => void;
  onEarnBadge: (id: BadgeId, at: number) => void;
  onFinish: () => void;
  onExit: () => void;
  returnToSource?: boolean;
  onGuide?: (key: ActivityGuide, success: boolean) => void;
  dailyRound?: DailyRound;
  onDaily?: (id: string, index: number, event: RoundEvent) => void;
  compare?: TwinPair;
  onTwinsReviewed?: (pair: TwinPair) => void;
  mode?: ActivityMode;
  readFirstReview?: boolean;
  onBuild?: (id: string) => void;
  newBook?: Book;
  onRead?: (book: Book) => void;
  newAccessory?: Accessory;
  onWear?: (item: Accessory) => void;
};

export default function SessionRunner({
  items,
  learning,
  settings,
  onRecord,
  onEarnBadge,
  onStrokeComplete,
  onFinish,
  onExit,
  returnToSource,
  onGuide,
  dailyRound,
  onDaily,
  compare,
  onTwinsReviewed,
  newBook,
  onRead,
  newAccessory,
  onWear,
  onBuild,
  mode = "learn",
  readFirstReview = false,
}: Props) {
  const [initial] = useState(learning);
  const badgeMode = mode === "apple" ? "listen" : mode;
  const [twins, setTwins] = useState(() => {
    if (!dailyRound)
      return compare ?? (mode === "learn" ? nextTwins(learning) : undefined);
    const ids = dailyRound.twins;
    return ids
      ? { left: byId.get(ids[0])!, right: byId.get(ids[1])! }
      : undefined;
  });
  const [steps] = useState(() =>
    dailyRound
      ? dailyRound.steps.map((s) => ({ kind: s.kind, item: byId.get(s.id)! }))
      : mode === "learn"
        ? planSession(items, settings.pace, initial)
        : items.map((item) => ({
            item,
            kind: mode === "pair" ? ("pair" as const) : ("quiz" as const),
          })),
  );
  const [index, setIndex] = useState(dailyRound?.index ?? 0);
  const planned = dailyRound?.steps[index];
  const saved = dailyRound?.index === index ? dailyRound.progress : undefined;
  const checkpoint =
    dailyRound &&
    ((event: RoundEvent) => onDaily?.(dailyRound.id, index, event));
  const [extraTrace, setExtraTrace] = useState(!!saved?.extraTrace);
  const [strokeMode, setStrokeMode] = useState<
    "light" | "unavailable" | undefined
  >(saved?.light ? "light" : undefined);
  const unavailable = strokeMode === "unavailable";
  const [solved, setSolved] = useState(!!saved?.assembled && !extraTrace);
  const [explored, setExplored] = useState(!!saved?.explored);
  const [narrated, setNarrated] = useState(false);
  const [inDialog, setInDialog] = useState(false);
  const [paused, setPaused] = useState(false);
  const [quiet, setQuiet] = useState(0);
  const showMuted = () => setQuiet((n) => n + 1);
  const [watered, water] = useState(false);
  const outfit = useContext(RabbitOutfit);
  const known = useRef(new Set(Object.keys(initial.badges)));
  const advanced = useRef(-1);
  const mistakes = useRef(new Set<string>());
  const lastTransition = useRef(index);
  const childHelp = useRef<(() => void) | null>(null);
  const step = steps[index];
  const item = step?.item;
  const kind = extraTrace ? "stroke" : step?.kind;
  const finished = !step;
  const effect = (cue: Cue) =>
    feedback(cue, settings.sound && settings.enableSfx);
  const suspend = useCallback(() => {
    stopAudio();
    setPaused(true);
    setNarrated(false);
  }, []);
  const home = useActivity(paused, suspend);
  useLayoutEffect(() => stopAudio, []);
  const pauseDialog = paused && (
    <PauseDialog
      sound={settings.sound}
      resume={() => setPaused(false)}
      exit={home ?? onExit}
    />
  );
  useEffect(() => {
    if (!quiet) return;
    const timer = window.setTimeout(() => setQuiet(0), 2400);
    return () => window.clearTimeout(timer);
  }, [quiet]);
  const guide: ActivityGuide | "learn" = twins
    ? "twins"
    : kind === "intro" || !kind
      ? "learn"
      : kind === "quiz"
        ? "listen"
        : kind === "stroke" &&
            (!settings.enableStroke || strokeMode === "light")
          ? "light"
          : kind;
  const beforePrompt: SequenceTrack[] =
    guide !== "learn" && !settings.heardGuides.includes(guide)
      ? ["guides/" + guide]
      : [];
  useLayoutEffect(() => {
    if (
      !settings.sound ||
      paused ||
      finished ||
      solved ||
      unavailable ||
      (!twins && (kind === "intro" || kind === "quiz" || kind === "fill"))
    )
      return;
    const targets = twins ? [twins.left.id, twins.right.id] : [item.id];
    void playSequence([...beforePrompt, ...targets]);
    return stopAudio;
  }, [twins, index, kind, paused, settings.sound, unavailable]);
  const rabbit = useRabbitHelp({
    active:
      !paused &&
      !inDialog &&
      (finished ||
        unavailable ||
        !!twins ||
        kind === "intro" ||
        (solved && (kind !== "quiz" || explored))),
    action: twins ? "twins" : index + "-" + kind + "-" + watered,
    onHelp(level, requested) {
      if (level !== 2 && !requested) return;
      if (twins) onGuide?.("twins", false);
      if (!settings.sound) return;
      if (finished) void speakGuide(watered ? "done" : "water");
      else if (twins)
        void playSequence(["guides/twins", twins.left.id, twins.right.id]);
      else if (kind === "intro")
        void speakGuide(
          steps[index + 1]?.kind === "build"
            ? "build"
            : settings.enableStroke
              ? "stroke"
              : "light",
        );
    },
  });
  function explore() {
    if (kind === "intro" && !explored) checkpoint?.({ type: "explore" });
    setExplored(true);
    rabbit.reset();
  }
  function helpNow() {
    if (paused) return;
    if (childHelp.current && !solved && !unavailable) childHelp.current();
    else {
      if (!twins && (kind === "intro" || solved)) {
        if (kind === "intro") checkpoint?.({ type: "explore" });
        setExplored(true);
      }
      rabbit.request();
    }
  }
  // 讲解须自然播完。点读、故事或跟读后保留当前字卡，直到孩子选择箭头。
  const autoDelay =
    paused || inDialog || twins || finished || explored
      ? 0
      : kind === "quiz" && solved
        ? 900
        : kind === "stroke" && solved
          ? 1200
          : kind === "intro" && settings.sound && narrated
            ? 2000
            : kind === "build" && solved && (narrated || !settings.sound)
              ? 1800
              : kind === "fill" && solved && narrated
                ? 1000
                : 0;
  useEffect(() => {
    if (!autoDelay) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden && !document.querySelector("dialog[open]")) next();
    }, autoDelay);
    return () => window.clearTimeout(timer);
  }, [autoDelay, index, kind]);
  // 等上一题清理播放通道后再发声，避免翻页和结算反馈被打断。
  useEffect(() => {
    if (lastTransition.current === index) return;
    lastTransition.current = index;
    if (finished && settings.sound) void speakGuide("water");
    feedback(finished ? "done" : "next", settings.sound && settings.enableSfx);
  }, [index, finished, settings.sound, settings.enableSfx]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) suspend();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [suspend]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [index, extraTrace]);
  function earn(id: BadgeId) {
    if (known.current.has(id)) return;
    known.current.add(id);

    onEarnBadge(id, Date.now());
  }
  function next(completedItem = item) {
    if (paused || advanced.current === index) return;
    advanced.current = index;
    stopAudio();
    if (checkpoint) {
      // 答题和最后一笔在成功时已保存；这里只推进手动步骤或跳过。
      if (
        kind === "intro" ||
        kind === "build" ||
        (kind === "stroke" && !solved)
      )
        checkpoint({ type: "next" });
    } else {
      if (initial.progress[completedItem.id]) earn("revisit");
      if (kind === "intro") onRecord(item.id, "exposure");
    }
    setExplored(false);
    setNarrated(false);
    setExtraTrace(false);
    setStrokeMode(undefined);
    setSolved(false);
    setIndex(index + 1);
    if (!dailyRound && index + 1 === steps.length) {
      earn(badgeMode);
      onFinish();
    }
  }
  if (!step) {
    const wearingGift =
      newAccessory && outfit[newAccessory.slot] === newAccessory.id;
    return (
      <main
        className="activity-shell completion journey-finish"
        data-watered={watered}
      >
        {pauseDialog}
        <button
          className="finish-help"
          aria-label="小兔帮忙"
          onClick={rabbit.request}
        >
          <RabbitCompanion
            className={`finish-bunny${wearingGift ? " wearing-gift" : ""}`}
            mood={watered ? "wave" : "happy"}
            paused={paused}
          />
        </button>
        <h1>
          {mode === "apple"
            ? `摘到 ${items.length} 个苹果！`
            : watered
              ? "长大啦！"
              : dailyRound
                ? "今日小任务完成啦！"
                : "完成啦！"}
        </h1>
        <RoundBadges
          before={initial.badges}
          badges={learning.badges}
          sound={settings.sound}
          enableSfx={settings.enableSfx}
        />
        {watered ? (
          <div className="grown-mark">
            <GrowthBed state={learning} sound={settings.sound} items={items} />
          </div>
        ) : (
          <div
            className="completed-characters seed-row"
            role="group"
            aria-label="等着浇水的汉字种子"
          >
            {items.map((c) => (
              <span key={c.id}>{c.char}</span>
            ))}
          </div>
        )}
        {!watered && (
          <button
            className={
              "button primary water-seeds" +
              (rabbit.level > 0 ? " rabbit-focus" : "") +
              (rabbit.level >= 2 ? " rabbit-point" : "")
            }
            onClick={() => {
              stopAudio();
              if (settings.sound) void speakGuide("done");
              water(true);
              effect("water");
            }}
          >
            <img src="/assets/game/pieces/can.webp" alt="" width={46} />
            浇浇水
          </button>
        )}
        {watered && (
          <CompletionReward
            effect={effect}
            newBook={newBook}
            newAccessory={newAccessory}
            onWear={onWear}
            onRead={onRead}
            sound={settings.sound}
          />
        )}
        <button
          className={
            "button finish-home " +
            (watered ? "primary" : "secondary") +
            (watered && rabbit.level ? " rabbit-focus" : "") +
            (watered && rabbit.level >= 2 ? " rabbit-point" : "")
          }
          onClick={onExit}
        >
          {returnToSource ? (
            <ArrowLeft size={28} weight="bold" />
          ) : (
            <House size={28} weight="fill" />
          )}
          玩好了
        </button>
        {returnToSource && home && (
          <button className="button secondary" onClick={home}>
            <House size={26} weight="fill" /> 回花园
          </button>
        )}
      </main>
    );
  }
  const lastResult = initial.progress[item.id]?.lastResult;
  const common: ActivityStepProps = {
    saved,
    checkpoint,
    choices: planned?.choices,
    helpButton: childHelp,
    onExplore: explore,
    onNarrated: () => setNarrated(true),
    onPractice:
      guide !== "learn" ? (success) => onGuide?.(guide, success) : undefined,
    item,
    onMuted: showMuted,
    autoPrompt: !twins,
    beforePrompt,
    round: mode === "learn" ? items : undefined,
    paused,
    settings,
    effect,
    onEffort: earn,
    onSolved: () => setSolved(true),
    onAnswer: (outcome, evidence) => {
      if (checkpoint) {
        if (outcome !== "incorrect")
          checkpoint({ type: "next", result: outcome });
        return;
      }
      if (outcome === "incorrect") mistakes.current.add(item.id);
      onRecord(
        item.id,
        outcome,
        mistakes.current.has(item.id)
          ? { ...evidence, keepDue: true }
          : evidence,
      );
    },
  };
  const label =
    kind === "intro"
      ? "看一看"
      : kind === "quiz"
        ? "听一听"
        : kind === "fill"
          ? "读一读"
          : kind === "pair"
            ? "配一配"
            : kind === "stroke"
              ? guide === "stroke"
                ? "描一描"
                : "点亮笔画"
              : kind === "build"
                ? "拼一拼"
                : "点一点";
  const nextLabel =
    kind === "intro"
      ? "动手玩"
      : kind === "stroke" && !solved
        ? "这次先跳过"
        : "继续";
  const ready =
    kind === "intro" ||
    kind === "stroke" ||
    (solved && (kind !== "quiz" || explored));
  return (
    <MotionConfig reducedMotion="user">
      <main className="journey" data-help={rabbit.level} data-paused={paused}>
        <header className="journey-bar">
          <button onClick={suspend} aria-label="返回花园">
            <ArrowLeft size={26} />
          </button>
          <button
            className="journey-guide"
            aria-label="听怎么玩"
            onClick={helpNow}
          >
            <RabbitCompanion
              className="journey-rabbit"
              mood={solved ? "happy" : "idle"}
              paused={paused || inDialog}
            />
            <strong>{twins ? "找不同" : label}</strong>
            <span
              className="journey-progress"
              role="progressbar"
              aria-label="本轮旅程"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={twins ? 0 : index + 1}
              aria-valuetext={
                twins
                  ? "找不同"
                  : label +
                    "，第" +
                    (index + 1) +
                    "步，共" +
                    steps.length +
                    "步"
              }
            >
              {steps.map((_, i) => (
                <span
                  aria-hidden="true"
                  key={i}
                  className={!twins && i <= index ? "reached" : ""}
                  aria-current={!twins && i === index ? "step" : undefined}
                />
              ))}
              <Gift size={19} weight="duotone" />
            </span>
          </button>
          <div>
            <button aria-label="暂停" onClick={suspend}>
              <Pause size={24} weight="fill" />
            </button>
          </div>
        </header>
        {!!quiet && <MutedNotice />}
        {twins ? (
          <TwinCard
            {...twins}
            paused={paused}
            settings={settings}
            focusContinue={!paused && !rabbit.busy}
            showHand={rabbit.level >= 2}
            onExplore={rabbit.reset}
            onContinue={() => {
              earn("twins");
              onGuide?.("twins", true);
              if (checkpoint) checkpoint({ type: "twins", pair: twins });
              else onTwinsReviewed?.(twins);
              setTwins(undefined);
            }}
          />
        ) : (
          <>
            <motion.section
              className={"journey-step step-" + kind}
              key={kind === "pair" ? "pair" : index + "-" + kind}
              onPointerDownCapture={
                kind === "intro" || solved ? explore : undefined
              }
              onClickCapture={kind === "intro" ? explore : undefined}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 25 }}
            >
              {kind === "pair" && (
                <PictureMatch
                  items={items}
                  helpButton={childHelp}
                  onPractice={common.onPractice}
                  sound={settings.sound}
                  paused={paused}
                  advance={next}
                  encourage={() => earn("trying")}
                  answer={(id, result) => {
                    if (result === "incorrect") mistakes.current.add(id);
                    onRecord(id, result, { keepDue: mistakes.current.has(id) });
                  }}
                />
              )}
              {kind === "intro" && (
                <Encounter
                  {...common}
                  onDialog={setInDialog}
                  autoPrompt={
                    !explored &&
                    (!!dailyRound ||
                      lastResult !== "independent" ||
                      (readFirstReview && index === 0))
                  }
                  shortReading={
                    planned?.short ??
                    (lastResult === "independent" || lastResult === "assisted")
                  }
                />
              )}
              {kind === "build" && (
                <RadicalBuilder
                  {...common}
                  practiceCount={
                    planned?.practice ??
                    initial.progress[item.id]?.buildCount ??
                    0
                  }
                  onSolved={() => {
                    if (checkpoint) checkpoint({ type: "built" });
                    else onBuild?.(item.id);
                    setSolved(true);
                  }}
                />
              )}
              {kind === "stroke" && (
                <StrokeSandbox
                  character={item}
                  light={!settings.enableStroke}
                  startAt={saved?.strokes}
                  switched={settings.enableStroke && saved?.light}
                  onModeChange={setStrokeMode}
                  helpButton={childHelp}
                  sound={settings.sound}
                  familiar={settings.heardGuides.includes(
                    guide === "stroke" ? "stroke" : "light",
                  )}
                  onPractice={common.onPractice}
                  onProgress={(strokes, light) =>
                    checkpoint?.({ type: "pen", strokes, light })
                  }
                  onMiss={() => {
                    if (settings.sound) void speakGuide("start-here");
                  }}
                  paused={paused}
                  onStroke={() => effect("stroke")}
                  onComplete={(traced) => {
                    setSolved(true);
                    if (checkpoint) checkpoint({ type: "next", traced });
                    else if (traced) onStrokeComplete(item.id);
                    effect("trace");
                  }}
                />
              )}
              {kind === "quiz" && (
                <AudioQuiz
                  apple={
                    mode === "apple"
                      ? { picked: index + Number(solved), total: items.length }
                      : undefined
                  }
                  {...common}
                  stage={initial.progress[item.id]?.stage ?? "seed"}
                />
              )}
              {kind === "fill" && <SentenceFill {...common} />}
            </motion.section>
            <div
              key={index}
              className={"journey-nav" + (kind === "intro" ? " intro-nav" : "")}
            >
              {settings.enableSpeakAlong && !paused && kind === "intro" && (
                <SpeakAlong
                  key={index}
                  item={item}
                  settings={settings}
                  onDialog={(open) => {
                    if (open) explore();
                    setInDialog(open);
                  }}
                />
              )}
              {kind === "build" && settings.enableStroke && solved && (
                <button
                  className="button secondary"
                  onClick={() => {
                    checkpoint?.({ type: "trace" });
                    setNarrated(false);
                    setExplored(false);
                    setExtraTrace(true);
                    setSolved(false);
                  }}
                >
                  也描一描
                </button>
              )}
              {ready && (
                <button
                  className={
                    "button " +
                    (kind === "stroke" && !solved && !unavailable
                      ? "secondary"
                      : "primary") +
                    ((kind === "intro" &&
                      (!settings.sound || narrated || explored)) ||
                    unavailable ||
                    rabbit.level
                      ? " rabbit-focus"
                      : "") +
                    (unavailable || rabbit.level >= 2 ? " rabbit-point" : "")
                  }
                  onClick={() => next()}
                >
                  {nextLabel}
                  {kind === "stroke" && !solved && !unavailable ? (
                    <SkipForward size={23} />
                  ) : (
                    <ArrowRight size={23} />
                  )}
                </button>
              )}
            </div>
          </>
        )}
        {pauseDialog}
      </main>
    </MotionConfig>
  );
}
