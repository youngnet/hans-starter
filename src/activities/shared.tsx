import {
  useLayoutEffect,
  useSyncExternalStore,
  useRef,
  useState,
  type RefObject,
} from "react";
import { SpeakerHigh } from "@phosphor-icons/react";
import {
  currentPlayback,
  audioTimeoutMs,
  observePlayback,
  audiblePlayback,
  playSequence,
  type SequenceTrack,
  type PlaybackEvents,
  speakCharacter,
  speakGuide,
  speakExploration,
  stopAudio,
  type Cue,
} from "../media/audioEngine";
import type {
  AnswerResult,
  Assistance,
  CharacterData,
  EffortBadgeId,
  AppSettings,
} from "../types";
import type { Evidence } from "../domain/scheduler";

import { useRabbitHelp, type HelpButton } from "./useRabbitHelp";
import type { RoundEvent, StepProgress } from "../domain/daily";

export type ActivityStepProps = {
  saved?: StepProgress;
  choices?: string[];
  checkpoint?: (event: RoundEvent) => void;
  helpButton?: HelpButton;
  onExplore?: () => void;
  onNarrated?: () => void;
  onPractice?: (success: boolean) => void;
  item: CharacterData;
  paused: boolean;
  onMuted?: () => void;
  autoPrompt?: boolean;
  beforePrompt?: SequenceTrack[];
  round?: CharacterData[];
  settings: AppSettings;
  effect: (sound: Cue) => void;
  onEffort: (id: EffortBadgeId) => void;
  onSolved: () => void;
  onAnswer: (result: AnswerResult, evidence: Evidence) => void;
};

type QuestionProps = Omit<ActivityStepProps, "settings"> & {
  settings: Pick<AppSettings, "sound">;
  answered?: boolean;
  onAudioProof?: (heard: boolean) => void;
};

// 只在当前题音已经启动、没展示过答案时允许独立答对。暂停后重新取得播放凭据。
export function useReading(
  {
    item,
    settings,
    paused,
    onEffort,
    onMuted,
    saved,
    checkpoint,
    onAudioProof,
  }: QuestionProps,
  waitForAudio = false,
) {
  const [notice, setNotice] = useState("");
  const [highlight, setHighlight] = useState(-1);
  const token = useRef(0);
  const heard = useRef(false);
  const questionId = useRef(-1);
  const [pendingQuestion, setPendingQuestion] = useState<number | null>(null);
  const helped = useRef(!settings.sound || !!saved?.helped);
  const [sample, setSample] = useState(!settings.sound || !!saved?.example);
  function hint(example: boolean, reason?: Assistance) {
    helped.current = true;
    if (example) {
      setSample(true);
      // 已切换到看样找字，即使题音卡在启动阶段也可以马上点选。
      if (pendingQuestion !== null) {
        token.current++;
        setPendingQuestion(null);
        stopAudio();
      }
    }
    checkpoint?.({ type: "hint", example, reason });
  }
  useLayoutEffect(() => {
    if (!settings.sound && waitForAudio) hint(true, "muted");
    return () => {
      token.current++;
      heard.current = false;
      stopAudio();
    };
  }, [settings.sound, paused, item.id]);
  function failed() {
    heard.current = false;
    onAudioProof?.(false);
    setPendingQuestion(null);
    if (waitForAudio) hint(true, "unavailable");
    setNotice(
      settings.sound
        ? "暂时无法播放，看看图和字吧。"
        : "声音关着，看图也能玩。",
    );
  }
  async function read(
    play: (events: PlaybackEvents) => Promise<boolean>,
    question = false,
    intentional = true,
    onEnded?: () => void,
  ) {
    if (paused) return;
    const current = ++token.current;
    setNotice("");
    if (question) {
      heard.current = false;
      onAudioProof?.(false);
    }
    if (!settings.sound) {
      onMuted?.();
      return;
    }
    const playback = play({
      onEnded: () => {
        if (current === token.current) onEnded?.();
      },
      onError: () => {
        if (current !== token.current) return;
        token.current++;
        failed();
      },
    }).catch(() => false);
    const id = currentPlayback();
    if (question) {
      questionId.current = id;
      if (waitForAudio) setPendingQuestion(id);
    }
    const ok = await playback;
    if (current !== token.current) return;
    if (question && waitForAudio) setPendingQuestion(null);
    if (id !== currentPlayback()) return;
    if (ok) {
      if (question) {
        heard.current = true;
        onAudioProof?.(true);
      }
      if (intentional) onEffort("listening");
    } else failed();
  }
  const sentence = (
    intentional = true,
    before: SequenceTrack[] = [],
    onEnded?: () => void,
  ) =>
    read(
      (events) =>
        speakExploration(
          item.id,
          item.theme,
          {
            text: item.sentence + item.question,
            highlight: setHighlight,
            ...events,
          },
          before,
        ),
      true,
      intentional,
      onEnded,
    );
  useLayoutEffect(() => {
    if (pendingQuestion === null || paused || !settings.sound) return;
    const timeout = window.setTimeout(() => {
      if (pendingQuestion !== currentPlayback()) return;
      token.current++;
      stopAudio();
      failed();
    }, audioTimeoutMs);
    return () => window.clearTimeout(timeout);
  }, [pendingQuestion, paused, settings.sound]);
  return {
    read,
    sentence,
    highlight,
    notice,
    heard,
    helped,
    hint,
    sample,
    questionId,
    pendingQuestion,
  };
}

export function useQuestion(
  props: QuestionProps,
  prompt: "sentence" | "character",
  count: number,
) {
  const voice = useReading(props, true);
  const [wrong, setWrong] = useState<string[]>(props.saved?.wrong ?? []);
  const retry = wrong.length > 0;
  const [solved, setSolved] = useState(!!props.answered);
  const [holding, setHolding] = useState(false);
  const [suggest, setSuggest] = useState(
    wrong.length >= 2 ||
      !!(
        props.saved?.example &&
        (retry || props.saved.assistance === "sample")
      ),
  );
  const waiting = props.settings.sound && voice.pendingQuestion !== null;
  function ask(before: SequenceTrack[] = [], intentional = false) {
    if (prompt === "sentence") void voice.sentence(intentional, before);
    else
      void voice.read(
        (events) =>
          before.length
            ? playSequence([...before, { name: props.item.id, events }], 100)
            : speakCharacter(props.item.id, events),
        true,
        intentional,
      );
  }
  function demonstrate() {
    voice.hint(true);
    setSuggest(true);
  }
  const help = useRabbitHelp({
    active: !props.paused && !solved && !holding,
    button: props.helpButton,
    lastChoice: retry && count - wrong.length === 1,
    action: wrong.length,
    onHelp(level) {
      if (level >= 2) props.onPractice?.(false);
      if (level === 2 && props.settings.sound)
        ask(["guides/" + (prompt === "sentence" ? "fill" : "listen")]);
      if (level === 3) demonstrate();
    },
  });
  useLayoutEffect(() => {
    if (props.autoPrompt && props.settings.sound && !props.paused && !solved)
      ask(retry || props.saved?.helped ? [] : props.beforePrompt);
  }, [props.paused, props.settings.sound]);
  function replay() {
    help.reset();
    if (solved) props.onExplore?.();
    ask([], true);
  }
  function choose(id: string, evidence: Evidence) {
    if (waiting || solved || props.paused || wrong.includes(id)) return;
    if (retry) props.onEffort("trying");
    if (id !== props.item.id) {
      props.checkpoint?.({ type: "wrong", choice: id });
      if (!retry) props.onAnswer("incorrect", { ...evidence, chosenId: id });
      else demonstrate();
      props.onPractice?.(false);
      setWrong([...wrong, id]);
      if (props.settings.sound) ask(["guides/retry"]);
      props.effect("retry");
      return;
    }
    setSolved(true);
    const independent = voice.heard.current && !voice.helped.current && !retry;
    props.onAnswer(independent ? "independent" : "assisted", evidence);
    props.onPractice?.(independent);
    props.onSolved();
    if (props.settings.sound) {
      if (evidence.sentence) void voice.sentence(false, [], props.onNarrated);
      else void speakGuide("correct");
    }
    props.effect(evidence.sentence ? "sentence" : "correct");
  }
  return {
    ...voice,
    replay,
    waiting,
    choose,
    solved,
    retry,
    wrong,
    help,
    hold(active: boolean) {
      setHolding(active);
      if (active) help.reset();
    },
    suggest: suggest && !solved,
  };
}

export function Sentence({
  item,
  highlight,
  hidden = false,
  onGap,
}: {
  item: CharacterData;
  highlight: number;
  hidden?: boolean;
  onGap?: () => void;
}) {
  return (
    <span className="journey-line">
      {Array.from(item.sentence).map((char, i) =>
        hidden && char === item.char ? (
          <button
            className="journey-gap"
            key={i}
            aria-label="空格"
            onClick={onGap}
          >
            ？
          </button>
        ) : (
          <span
            key={i}
            className={
              i === highlight ? "reading" : char === item.char ? "target" : ""
            }
          >
            {char}
          </span>
        ),
      )}
    </span>
  );
}

export function Listen({
  label,
  questionId,
  onClick,
  children,
}: {
  label: string;
  questionId: RefObject<number>;
  onClick: () => void;
  children: string;
}) {
  const playing =
    useSyncExternalStore(observePlayback, audiblePlayback) ===
    questionId.current;
  return (
    <button
      className={"journey-listen" + (playing ? " is-playing" : "")}
      aria-label={label}
      onClick={onClick}
    >
      <SpeakerHigh weight="fill" size={28} />
      {children}
    </button>
  );
}

// 指针拖动与点击共用提交入口。离开目标松手时阻止合成的 click。
export function Tile({
  label,
  text,
  drop,
  onHold,
  onPick,
  disabled,
  wrong,
  suggested,
}: {
  label: string;
  text: string;
  drop?: RefObject<HTMLElement | null>;
  onHold?: (active: boolean) => void;
  onPick: () => void;
  disabled?: boolean;
  wrong?: boolean;
  suggested?: boolean;
}) {
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const moved = useRef(false);
  function reset(button: HTMLButtonElement) {
    if (drag.current) onHold?.(false);
    button.style.transform = "";
    button.style.zIndex = "";
    drag.current = null;
  }
  return (
    <button
      className={
        "journey-tile" +
        (wrong ? " wrong" : "") +
        (suggested ? " suggested" : "") +
        (suggested && !disabled ? " rabbit-point" : "")
      }
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        if (!moved.current || e.detail === 0) onPick();
      }}
      onPointerDown={(e) => {
        if (!drop || !e.isPrimary || e.button !== 0) return;
        moved.current = false;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        onHold?.(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y;
        if (Math.hypot(dx, dy) > 7) moved.current = true;
        if (moved.current) {
          e.currentTarget.style.transform =
            "translate(" + dx + "px," + dy + "px)";
          e.currentTarget.style.zIndex = "2";
        }
      }}
      onPointerUp={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        reset(e.currentTarget);
        const box = drop?.current?.getBoundingClientRect();
        if (
          moved.current &&
          box &&
          e.clientX >= box.left &&
          e.clientX <= box.right &&
          e.clientY >= box.top &&
          e.clientY <= box.bottom
        )
          onPick();
      }}
      onPointerCancel={(e) => reset(e.currentTarget)}
      onLostPointerCapture={(e) => reset(e.currentTarget)}
    >
      {text}
    </button>
  );
}
