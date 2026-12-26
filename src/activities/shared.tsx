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
  observePlayback,
  audiblePlayback,
  playSequence,
  type SequenceTrack,
  speakGuide,
  speakExploration,
  stopAudio,
  type Cue,
} from "../media/audioEngine";
import type {
  AnswerResult,
  CharacterData,
  EffortBadgeId,
  AppSettings,
} from "../types";
import type { Evidence } from "../domain/scheduler";

export type ActivityStepProps = {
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

// 同一轮的不同题目各自持有播放证明。切后台、静音、切题都让未返回的播放请求失效。
export function useReading(
  { item, settings, paused, onEffort, onMuted }: ActivityStepProps,
  waitForAudio = false,
) {
  const [notice, setNotice] = useState("");
  const [highlight, setHighlight] = useState(-1);
  const token = useRef(0);
  const heard = useRef(false);
  const questionId = useRef(-1);
  const [pendingQuestion, setPendingQuestion] = useState<number | null>(null);
  const helped = useRef(!settings.sound);
  useLayoutEffect(() => {
    if (!settings.sound) helped.current = true;
    return () => {
      token.current++;
      heard.current = false;
      stopAudio();
    };
  }, [settings.sound, paused, item.id]);
  async function read(
    play: () => Promise<boolean>,
    fallback: string,
    question = false,
    intentional = true,
  ) {
    if (paused) return;
    const current = ++token.current;
    setNotice("");
    if (question) heard.current = false;
    if (!settings.sound) onMuted?.();
    const playback = settings.sound && play().catch(() => false);
    const id = currentPlayback();
    if (question) {
      questionId.current = id;
      if (waitForAudio && settings.sound) setPendingQuestion(id);
    }
    const ok = await playback;
    if (current !== token.current) return;
    if (question && waitForAudio) setPendingQuestion(null);
    if (id !== currentPlayback()) return;
    if (ok) {
      if (question) heard.current = true;
      if (intentional) onEffort("listening");
    } else {
      helped.current = true;
      setNotice(
        (settings.sound ? "暂时无法播放，" : "声音关着，") +
          "和家人一起读“" +
          fallback +
          "”",
      );
    }
  }
  const sentence = (intentional = true, before: SequenceTrack[] = []) =>
    read(
      () =>
        speakExploration(
          item.id,
          item.theme,
          {
            text: item.sentence + item.question,
            highlight: setHighlight,
          },
          before,
        ),
      item.sentence,
      true,
      intentional,
    );
  // 设备长时间没有启动播放时，允许家长陪读。过期请求不能再提供听音证明。
  useLayoutEffect(() => {
    if (pendingQuestion === null || paused || !settings.sound) return;
    const timeout = window.setTimeout(() => {
      if (pendingQuestion !== currentPlayback()) return;
      token.current++;
      stopAudio();
      helped.current = true;
      setPendingQuestion(null);
      setNotice("暂时无法播放，和家人一起读“" + item.word + "”");
    }, 8000);
    return () => window.clearTimeout(timeout);
  }, [pendingQuestion, paused, settings.sound, item.word]);
  return {
    read,
    sentence,
    highlight,
    notice,
    heard,
    helped,
    questionId,
    pendingQuestion,
  };
}

export function useQuestion(
  props: ActivityStepProps,
  prompt: "sentence" | "character",
) {
  const voice = useReading(props, prompt === "character");
  const [wrong, setWrong] = useState<string[]>([]);
  const retry = wrong.length > 0;
  const [solved, setSolved] = useState(false);
  const waiting =
    prompt === "character" &&
    props.settings.sound &&
    voice.pendingQuestion !== null;
  function ask(before: SequenceTrack[] = [], intentional = false) {
    if (prompt === "sentence") void voice.sentence(false, before);
    else
      void voice.read(
        () => playSequence([...before, props.item.id], 100),
        props.item.word,
        true,
        intentional,
      );
  }
  // 每题独立挂载。暂停会清除听音证明，恢复后重新播题。
  useLayoutEffect(() => {
    if (props.autoPrompt && props.settings.sound && !props.paused && !solved)
      ask(props.beforePrompt);
  }, [props.paused, props.settings.sound]);
  function choose(id: string, evidence: Evidence) {
    if (waiting || solved || props.paused || wrong.includes(id)) return;
    if (retry) props.onEffort("trying");
    if (id !== props.item.id) {
      if (!retry) props.onAnswer("incorrect", { ...evidence, chosenId: id });
      setWrong([...wrong, id]);
      if (props.settings.sound) ask(["guides/retry"]);
      props.effect("retry");
      return;
    }
    setSolved(true);
    props.onAnswer(
      voice.heard.current && !voice.helped.current && !retry
        ? "independent"
        : "assisted",
      evidence,
    );
    props.onSolved();
    if (props.settings.sound) {
      if (evidence.sentence) void voice.sentence(false);
      else void speakGuide("correct");
    }
    props.effect(evidence.sentence ? "sentence" : "correct");
  }
  return {
    ...voice,
    ask,
    waiting,
    choose,
    solved,
    retry,
    wrong,
    suggest: wrong.length >= 2 && !solved,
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
  onPick,
  disabled,
  wrong,
  suggested,
}: {
  label: string;
  text: string;
  drop?: RefObject<HTMLElement | null>;
  onPick: () => void;
  disabled?: boolean;
  wrong?: boolean;
  suggested?: boolean;
}) {
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const moved = useRef(false);
  function reset(button: HTMLButtonElement) {
    button.style.transform = "";
    button.style.zIndex = "";
    drag.current = null;
  }
  return (
    <button
      className={
        "journey-tile" +
        (wrong ? " wrong" : "") +
        (suggested ? " suggested" : "")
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
