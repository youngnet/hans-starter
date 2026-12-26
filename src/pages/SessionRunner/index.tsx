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
  Check,
  Gift,
  MagicWand,
  Pause,
  Plant,
  SpeakerHigh,
  SkipForward,
} from "@phosphor-icons/react";
import { motion, MotionConfig } from "motion/react";
import {
  type ActivityStepProps,
  useReading,
  Sentence,
} from "../../activities/shared";
import MorphIntro from "../../activities/MorphIntro";
import { getMorphStory } from "../../activities/MorphIntro/morphData";
import RabbitCompanion, { RabbitOutfit } from "../../media/RabbitCompanion";
import PictureMatch from "../../activities/PictureMatch";
import { AudioQuiz } from "../../activities/AudioQuiz";
import RadicalBuilder from "../../activities/RadicalBuilder";
import SentenceFill from "../../activities/SentenceFill";
import StrokeSandbox from "../../activities/StrokeSandbox/StrokeSandbox";
import { Dialog } from "../../components/Dialog";
import type { Book } from "../../domain/books";
import { CompletionReward, RoundBadges } from "../../components/Celebration";
import { CharacterPicture } from "../../components/CharacterPicture";
import { GrowthBed } from "../GardenHome/GrowthBed";
import { planSession } from "../../domain/session";
import type { Evidence } from "../../domain/scheduler";
import {
  feedback,
  playSequence,
  type SequenceTrack,
  speakGuide,
  speakCharacter,
  speakStory,
  speakWord,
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
  onGuide?: (key: ActivityGuide) => void;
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

function Encounter(props: ActivityStepProps & { shortReading: boolean }) {
  const { item, settings, shortReading } = props;
  const voice = useReading(props);
  const [selected, setSelected] = useState(-1);
  const [showMorph, setShowMorph] = useState(false);
  const story = item.level === 1 && getMorphStory(item.id);
  useLayoutEffect(() => {
    if (!settings.sound || props.paused || showMorph || !props.autoPrompt)
      return;
    // 讲解音频已经包含读字和例词，避免初见时连续读两遍。
    void voice.read(
      () => (shortReading ? speakCharacter(item.id) : speakStory(item.id)),
      item.word,
      false,
      false,
    );
  }, [settings.sound, props.paused, props.autoPrompt, item.id, shortReading]);
  function openMorph() {
    stopAudio();
    setShowMorph(true);
  }
  const guideKey = ("morph-" + item.id) as Parameters<typeof speakGuide>[0];
  return (
    <>
      <div className="encounter-heading">
        <RabbitCompanion
          className="encounter-bunny"
          mood="idle"
          paused={showMorph || props.paused}
        />
        <h1>你好，{item.char}！</h1>
        {story && (
          <button className="encounter-magic invite-magic" onClick={openMorph}>
            <MagicWand weight="duotone" size={23} />
            变一变
          </button>
        )}
      </div>
      {showMorph && story && (
        <Dialog
          title={item.char + "的变形故事"}
          className="morph-dialog"
          onClose={() => {
            stopAudio();
            setShowMorph(false);
          }}
        >
          <MorphIntro
            item={item}
            paused={props.paused}
            pinyin={settings.pinyin}
            onStory={() =>
              void voice.read(() => speakGuide(guideKey), story.story)
            }
            onChangeStep={() => props.effect("tap")}
          />
          {voice.notice && <p role="status">{voice.notice}</p>}
        </Dialog>
      )}
      <div className="journey-spread">
        <div className="journey-letter">
          {settings.pinyin && <span>{item.pinyin}</span>}
          {story && (
            <button
              className="letter-morph"
              aria-label={"看看" + item.char + "怎么变"}
              onClick={openMorph}
            >
              <strong>{item.char}</strong>
            </button>
          )}
          <button
            className="letter-voice"
            aria-label={"听" + item.char + "的读音"}
            onClick={() => voice.read(() => speakCharacter(item.id), item.char)}
          >
            {!story && <strong>{item.char}</strong>}
            <small>
              <SpeakerHigh weight="fill" size={22} />
              听读音
            </small>
          </button>
        </div>
        <button
          className="journey-picture"
          aria-label="听图画和解释"
          onClick={() => voice.read(() => speakStory(item.id), item.meaning)}
        >
          <span>
            <CharacterPicture item={item} />
          </span>
          <small>
            <SpeakerHigh weight="fill" size={22} />
            {item.word}
          </small>
        </button>
      </div>
      <h2 className="journey-words-title">词语朋友</h2>
      <div className="journey-words">
        {item.words.map((word, i) => (
          <button
            key={word}
            aria-label={"听" + word}
            className={selected === i ? "picked" : ""}
            onClick={() => {
              setSelected(i);
              void voice.read(() => speakWord(item.id, i), word);
              props.effect("word");
            }}
          >
            <SpeakerHigh size={19} />
            {word}
          </button>
        ))}
      </div>
      <button
        className="journey-sentence"
        aria-label="听例句和问题"
        onClick={() => voice.sentence()}
      >
        <SpeakerHigh size={22} />
        <Sentence item={item} highlight={voice.highlight} />
      </button>
      {!showMorph && voice.notice && <p role="status">{voice.notice}</p>}
    </>
  );
}

export default function SessionRunner({
  items,
  learning,
  settings,
  onRecord,
  onEarnBadge,
  onStrokeComplete,
  onFinish,
  onExit,
  onGuide,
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
  const [twins, setTwins] = useState(
    () => compare ?? (mode === "learn" ? nextTwins(learning) : undefined),
  );
  const [steps] = useState(() =>
    mode === "learn"
      ? planSession(items, settings.pace, initial)
      : items.map((item) => ({
          item,
          kind: mode === "pair" ? ("pair" as const) : ("quiz" as const),
        })),
  );
  const [index, setIndex] = useState(0);
  const [solved, setSolved] = useState(false);
  const [extraTrace, setExtraTrace] = useState(false);
  const [paused, setPaused] = useState(false);
  const [quiet, setQuiet] = useState(0);
  const showMuted = () => setQuiet((n) => n + 1);
  const [watered, water] = useState(false);
  const outfit = useContext(RabbitOutfit);
  const [revealed, reveal] = useState(false);
  const known = useRef(new Set(Object.keys(initial.badges)));
  const advanced = useRef(-1);
  const mistakes = useRef(new Set<string>());
  const lastTransition = useRef(0);
  const replayQuizGuide = useRef<(() => void) | null>(null);
  const step = steps[index];
  const item = step?.item;
  const kind = extraTrace ? "stroke" : step?.kind;
  const finished = !step;
  const effect = (cue: Cue) =>
    feedback(cue, settings.sound && settings.enableSfx);
  const suspend = useCallback(() => {
    stopAudio();
    setPaused(true);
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
        : kind === "stroke" && !settings.enableStroke
          ? "light"
          : kind;
  const beforePrompt: SequenceTrack[] =
    guide !== "learn" && !settings.heardGuides.includes(guide)
      ? [{ name: "guides/" + guide, onStart: () => onGuide?.(guide) }]
      : [];
  useLayoutEffect(() => {
    if (
      !settings.sound ||
      paused ||
      finished ||
      solved ||
      (!twins && (kind === "intro" || kind === "quiz" || kind === "fill"))
    )
      return;
    const targets = twins ? [twins.left.id, twins.right.id] : [item.id];
    void playSequence([...beforePrompt, ...targets]);
    return stopAudio;
  }, [twins, index, kind, paused, settings.sound]);
  useEffect(() => {
    if (kind !== "quiz" || !solved || paused) return;
    const timer = window.setTimeout(() => next(), 900);
    return () => window.clearTimeout(timer);
  }, [kind, solved, paused, index]);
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
    if (initial.progress[completedItem.id]) earn("revisit");
    if (kind === "intro") onRecord(item.id, "exposure");
    setExtraTrace(false);
    setSolved(false);
    setIndex(index + 1);
    if (index + 1 === steps.length) {
      earn(badgeMode);
      onFinish();
    }
  }
  if (!step) {
    const gift = newBook || newAccessory;
    const wearingGift =
      newAccessory && outfit[newAccessory.slot] === newAccessory.id;
    return (
      <main
        className="activity-shell completion journey-finish"
        data-watered={watered}
      >
        {pauseDialog}
        <RabbitCompanion
          className={`finish-bunny${wearingGift ? " wearing-gift" : ""}`}
          mood={watered ? "pour" : "happy"}
        />
        <h1>
          {mode === "apple"
            ? `摘到 ${items.length} 个苹果！`
            : watered
              ? "长大啦！"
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
            className="button secondary water-seeds"
            onClick={() => {
              stopAudio();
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
            onReveal={() => reveal(true)}
            sound={settings.sound}
          />
        )}
        {watered && (!gift || revealed) && (
          <>
            <details className="parent-prompt">
              <summary>
                <Plant size={21} aria-hidden="true" /> 和家人一起做
              </summary>
              <p>{items[0].parentTip}</p>
            </details>
            <button className="button primary" onClick={onExit}>
              玩好了 <Check size={22} />
            </button>
          </>
        )}
      </main>
    );
  }
  const lastResult = initial.progress[item.id]?.lastResult;
  const common: ActivityStepProps = {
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
              ? settings.enableStroke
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
    kind === "intro" || kind === "stroke" || (solved && kind !== "quiz");
  return (
    <MotionConfig reducedMotion="user">
      <main className="journey">
        <header className="journey-bar">
          <button onClick={suspend} aria-label="返回花园">
            <ArrowLeft size={26} />
          </button>
          <button
            className="journey-guide"
            aria-label="听怎么玩"
            onClick={() => {
              if (!settings.sound) showMuted();
              else if (replayQuizGuide.current) replayQuizGuide.current();
              else void speakGuide(guide);
            }}
          >
            <strong>
              <SpeakerHigh size={20} weight="fill" />
              {twins ? "找不同" : label}
            </strong>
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
            onContinue={() => {
              earn("twins");
              onTwinsReviewed?.(twins);
              setTwins(undefined);
            }}
          />
        ) : (
          <>
            <motion.section
              className={"journey-step step-" + kind}
              key={kind === "pair" ? "pair" : index + "-" + kind}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 25 }}
            >
              {kind === "pair" && (
                <PictureMatch
                  items={items}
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
                  autoPrompt={
                    lastResult !== "independent" ||
                    (readFirstReview && index === 0)
                  }
                  shortReading={
                    lastResult === "independent" || lastResult === "assisted"
                  }
                />
              )}
              {kind === "build" && (
                <RadicalBuilder
                  {...common}
                  practiceCount={initial.progress[item.id]?.buildCount ?? 0}
                  onSolved={() => {
                    onBuild?.(item.id);
                    setSolved(true);
                  }}
                />
              )}
              {kind === "stroke" && (
                <StrokeSandbox
                  character={item}
                  light={!settings.enableStroke}
                  onMiss={() => {
                    if (settings.sound) void speakGuide("start-here");
                  }}
                  paused={paused}
                  onStroke={() => effect("stroke")}
                  onComplete={() => {
                    setSolved(true);
                    if (settings.enableStroke) onStrokeComplete(item.id);
                    effect("trace");
                  }}
                />
              )}
              {kind === "quiz" && (
                <AudioQuiz
                  replayGuide={replayQuizGuide}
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
                <SpeakAlong key={index} item={item} settings={settings} />
              )}
              {kind === "build" && settings.enableStroke && solved && (
                <button
                  className="button secondary"
                  onClick={() => {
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
                    (kind === "stroke" && !solved ? "secondary" : "primary")
                  }
                  onClick={() => next()}
                >
                  {nextLabel}
                  {kind === "stroke" && !solved ? (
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
