import type { Accessory } from "../../domain/garden";
import { nextTwins, type TwinPair } from "../../domain/questions";
import TwinCard from "../../activities/TwinCard";
import SpeakAlong from "../../activities/SpeakAlong";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Gift,
  MagicWand,
  Pause,
  Plant,
  SpeakerHigh,
  SpeakerSlash,
} from "@phosphor-icons/react";
import { motion, MotionConfig } from "motion/react";
import { Capacitor } from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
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
import { CompletionReward } from "../../components/Celebration";
import { CharacterPicture } from "../../components/CharacterPicture";
import { GrowthBed } from "../GardenHome/GrowthBed";
import { planSession } from "../../domain/session";
import type { Evidence } from "../../domain/scheduler";
import {
  feedback,
  speakGuide,
  speakCharacter,
  speakStory,
  speakWord,
  stopAudio,
  type Cue,
} from "../../media/audioEngine";
import type {
  ActivityMode,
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
  onToggleSound: () => void;
  onTwinsReviewed?: (pair: TwinPair) => void;
  mode?: ActivityMode;
  onBuild?: (id: string) => void;
  newBook?: Book;
  onRead?: (book: Book) => void;
  newAccessory?: Accessory;
  onWear?: (item: Accessory) => void;
};

function Encounter(props: ActivityStepProps & { wordsOnly: boolean }) {
  const { item, wordsOnly, settings } = props;
  const voice = useReading(props);
  const [selected, setSelected] = useState(-1);
  const [showMorph, setShowMorph] = useState(false);
  const story = !wordsOnly && item.level === 1 && getMorphStory(item.id);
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
          mood={wordsOnly ? "think" : "idle"}
          paused={showMorph || props.paused}
        />
        <h1>{wordsOnly ? "点一点，读一读" : "你好，" + item.char + "！"}</h1>
        {story && (
          <button className="encounter-magic" onClick={openMorph}>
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
              if (wordsOnly) props.onSolved();
            }}
          >
            <SpeakerHigh size={19} />
            {word}
          </button>
        ))}
      </div>
      {!wordsOnly && (
        <button
          className="journey-sentence"
          aria-label="听例句和问题"
          onClick={() => voice.sentence()}
        >
          <SpeakerHigh size={22} />
          <Sentence item={item} highlight={voice.highlight} />
        </button>
      )}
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
  onToggleSound,
  onTwinsReviewed,
  newBook,
  onRead,
  newAccessory,
  onWear,
  onBuild,
  mode = "learn",
}: Props) {
  const [initial] = useState(learning);
  const badgeMode = mode === "apple" ? "listen" : mode;
  const [twins, setTwins] = useState(() =>
    mode === "learn" ? nextTwins(learning) : undefined,
  );
  const [steps] = useState(() =>
    mode === "learn"
      ? planSession(items, settings.enableStroke, initial)
      : items.map((item) => ({
          item,
          kind: mode === "pair" ? ("pair" as const) : ("quiz" as const),
        })),
  );
  const [index, setIndex] = useState(0);
  const [solved, setSolved] = useState(false);
  const [extraTrace, setExtraTrace] = useState(false);
  const [pause, setPause] = useState<"break" | "pause" | null>(null);
  const [watered, water] = useState(false);
  const outfit = useContext(RabbitOutfit);
  const roundBadges = (Object.keys(learning.badges) as BadgeId[]).filter(
    (id) =>
      !initial.badges[id] ||
      learning.badges[id]?.tier !== initial.badges[id]?.tier,
  );
  const known = useRef(new Set(Object.keys(initial.badges)));
  const advanced = useRef(-1);
  const elapsed = useRef(0);
  const mistakes = useRef(new Set<string>());
  const lastTransition = useRef(0);
  const step = steps[index];
  const item = step?.item;
  const kind = extraTrace ? "stroke" : step?.kind;
  const paused = pause !== null;
  const finished = !step;
  const effect = (cue: Cue) =>
    feedback(cue, settings.sound && settings.enableSfx);
  const suspend = useCallback(() => {
    stopAudio();
    setPause((current) => current ?? "pause");
  }, []);
  useEffect(() => {
    if (finished || paused) return;
    const timer = window.setInterval(() => {
      if (++elapsed.current >= settings.sessionMinutes * 60) {
        elapsed.current = 0;
        stopAudio();
        setPause("break");
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [finished, paused, settings.sessionMinutes]);
  // 等上一题清理播放通道后再发声，避免翻页和结算反馈被打断。
  useEffect(() => {
    if (lastTransition.current === index) return;
    lastTransition.current = index;
    if (finished && settings.sound) void speakGuide("done");
    feedback(finished ? "done" : "next", settings.sound && settings.enableSfx);
  }, [index, finished, settings.sound, settings.enableSfx]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) suspend();
    };
    document.addEventListener("visibilitychange", hidden);
    const handle = Capacitor.isNativePlatform()
      ? NativeApp.addListener("appStateChange", (e) => {
          if (!e.isActive) suspend();
        })
      : undefined;
    return () => {
      stopAudio();
      document.removeEventListener("visibilitychange", hidden);
      void handle?.then((h) => h.remove()).catch(() => undefined);
    };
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
    const waterGift = !newBook && !newAccessory && !roundBadges.length;
    const wearingGift =
      newAccessory && outfit[newAccessory.slot] === newAccessory.id;
    return (
      <main className="activity-shell completion journey-finish">
        <RabbitCompanion
          className={`finish-bunny${wearingGift ? " wearing-gift" : ""}`}
          mood={watered ? "pour" : "happy"}
        />
        <h1>
          {mode === "apple"
            ? "摘到 " + items.length + " 个苹果啦！"
            : "小花园又长大啦！"}
        </h1>
        {watered ? (
          <div className="grown-mark">
            <GrowthBed state={learning} sound={settings.sound} items={items} />
          </div>
        ) : (
          <div
            className={`completed-characters${waterGift ? " seed-row" : ""}`}
            role="group"
            aria-label={waterGift ? "等着浇水的汉字种子" : "这一轮的汉字"}
          >
            {items.map((c) => (
              <span key={c.id}>
                {c.char}
                {!waterGift && <Check size={18} />}
              </span>
            ))}
          </div>
        )}
        {waterGift && !watered && (
          <button
            className="button secondary water-seeds"
            onClick={() => {
              water(true);
              effect("water");
            }}
          >
            <img src="/assets/game/pieces/can.webp" alt="" width={46} />
            浇浇水
          </button>
        )}
        <CompletionReward
          effect={effect}
          newBook={newBook}
          newAccessory={newAccessory}
          onRead={onRead}
          onWear={onWear}
          mode={badgeMode}
          count={items.length}
          badges={learning.badges}
          newBadgeIds={roundBadges}
        />
        <div className="parent-prompt">
          <Plant size={28} />
          <div>
            <strong>和家人一起做</strong>
            <p>{items[0].parentTip}</p>
          </div>
        </div>
        <button className="button primary" onClick={onExit}>
          玩好了 <Check size={22} />
        </button>
      </main>
    );
  }
  const common: ActivityStepProps = {
    item,
    autoPrompt: !twins,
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
  const guide = (
    {
      intro: "learn",
      quiz: "listen",
      fill: "fill",
      stroke: "stroke",
      build: "build",
      word: "word",
      pair: "pair",
    } as const
  )[kind];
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
              ? "描一描"
              : kind === "build"
                ? "拼一拼"
                : "点一点";
  const nextLabel =
    kind === "intro"
      ? steps[index + 1]?.kind === "intro"
        ? "下一个字"
        : "动手玩"
      : kind === "stroke" && !solved
        ? "这次先跳过"
        : "继续";
  const stageOf = (k: string) =>
    k === "intro" ? 0 : k === "quiz" || k === "pair" ? 2 : k === "fill" ? 3 : 1;
  const phases = ["看一看", "玩一玩", "找一找", "读句子"]
    .map((name, i) => ({ name, i }))
    .filter(({ i }) => steps.some((s) => stageOf(s.kind) === i));
  const ready = kind === "intro" || kind === "stroke" || solved;
  return (
    <MotionConfig reducedMotion="user">
      <main className="journey">
        <header className="journey-bar">
          <button onClick={onExit}>
            <ArrowLeft size={23} />
            先休息
          </button>
          <button
            className="journey-guide"
            aria-label="听怎么玩"
            disabled={!settings.sound}
            onClick={() => void speakGuide(twins ? "twins" : guide)}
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
              {phases.map(({ name, i }) => (
                <span
                  key={name}
                  className={!twins && i <= stageOf(kind) ? "reached" : ""}
                  aria-current={
                    !twins && i === stageOf(kind) ? "step" : undefined
                  }
                >
                  {name}
                </span>
              ))}
              <Gift size={19} weight="duotone" />
            </span>
          </button>
          <div>
            <button
              aria-label={settings.sound ? "关闭声音" : "开启声音"}
              onClick={onToggleSound}
            >
              {settings.sound ? (
                <SpeakerHigh size={24} />
              ) : (
                <SpeakerSlash size={24} />
              )}
            </button>
            <button aria-label="暂停" onClick={suspend}>
              <Pause size={24} weight="fill" />
            </button>
          </div>
        </header>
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
              {(kind === "intro" || kind === "word") && (
                <Encounter {...common} wordsOnly={kind === "word"} />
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
                  paused={paused}
                  onStroke={() => effect("stroke")}
                  onComplete={() => {
                    setSolved(true);
                    onStrokeComplete(item.id);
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
            <div className="journey-nav">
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
                  <ArrowRight size={23} />
                </button>
              )}
            </div>
          </>
        )}
        {paused && (
          <Dialog
            title={pause === "break" ? "让眼睛休息一下" : "小花园等你回来"}
            onClose={() => setPause(null)}
          >
            <button
              className="button primary full-width"
              onClick={() => setPause(null)}
            >
              继续玩
            </button>
            <button className="button full-width" onClick={onExit}>
              先去休息
            </button>
          </Dialog>
        )}
      </main>
    </MotionConfig>
  );
}
