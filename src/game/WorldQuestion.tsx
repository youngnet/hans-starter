import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, SpeakerHigh } from "@phosphor-icons/react";
import { useQuestion } from "../activities/shared";
import type { HelpButton } from "../activities/useRabbitHelp";
import { CharacterPicture } from "../components/CharacterPicture";
import { feedback } from "../media/audioEngine";
import type { CharacterData } from "../types";
import type { ParkEvent, ParkSession } from "./contracts";

type Props = {
  session: ParkSession;
  paused: boolean;
  item: CharacterData;
  alternative: CharacterData;
  sound: boolean;
  effects: boolean;
  helpButton: HelpButton;
  send: (event: ParkEvent) => void;
};

// 和每日任务共用播放凭据、重播、防抢答、无声样字与三级帮助。场景自身负责记录和结算。
export function WorldQuestion({
  session,
  paused,
  item,
  alternative,
  sound,
  effects,
  helpButton,
  send,
}: Props) {
  const [options] = useState(() =>
    Math.random() < 0.5 ? [item, alternative] : [alternative, item],
  );
  const handler = useRef(send);
  handler.current = send;
  const q = useQuestion(
    {
      item,
      paused,
      settings: { sound },
      autoPrompt: true,
      helpButton,
      answered: session.answered,
      saved: {
        wrong: session.retried ? [alternative.id] : [],
        helped: session.helped,
        example: session.helped,
      },
      effect: (cue) => feedback(cue, effects),
      onAudioProof: (heard) => send({ type: heard ? "heard" : "cancel-audio" }),
      checkpoint: (event) => {
        if (event.type === "hint") send({ type: "help" });
      },
      onEffort: () => {},
      onSolved: () => {},
      onAnswer: (_, evidence) =>
        send({ type: "answer", id: evidence.chosenId ?? item.id }),
    },
    "character",
    options.length,
  );
  useEffect(() => {
    if (!session.answered || paused) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden) handler.current({ type: "next" });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [session.answered, paused]);

  return (
    <section className="world-quiz" aria-label="听音认字">
      <span className="world-kicker">把小发现记在心里</span>
      <h1>{q.sample ? "找个一样的字" : "听一听，选一个字。"}</h1>
      {q.sample ? (
        <div className="world-hint" aria-label={"样字" + item.char}>
          <CharacterPicture item={item} />
          <strong>{item.char}</strong>
        </div>
      ) : (
        <button
          className="world-listen"
          aria-label="听题目"
          disabled={paused || q.solved}
          onClick={q.replay}
        >
          <SpeakerHigh size={34} weight="duotone" />
          <span>{q.waiting ? "正在播放…" : "听题目"}</span>
        </button>
      )}
      <div
        className="world-answers"
        aria-busy={q.waiting}
        data-help={q.help.level}
      >
        {options.map((option) => {
          const target = option.id === item.id;
          const wrong = q.wrong.includes(option.id);
          return (
            <button
              key={option.id}
              className={
                "world-answer" +
                (wrong ? " wrong" : "") +
                (target && q.solved ? " is-correct" : "") +
                (target && q.suggest ? " rabbit-focus rabbit-point" : "")
              }
              aria-label={"选字" + option.char}
              disabled={paused || q.waiting || q.solved || wrong}
              onClick={() => q.choose(option.id, { choices: options.length })}
            >
              {option.char}
              {q.solved && target && <Check size={24} />}
            </button>
          );
        })}
      </div>
      <div className="world-quiz-feedback" role="status">
        {q.solved
          ? "找到啦，继续和小兔一起玩。"
          : q.sample
            ? "看看上面的字，找个一样的。"
            : q.retry
              ? "没关系，再听一听。"
              : q.waiting
                ? "先听一听。"
                : "听到了，选一个字吧。"}
      </div>
      {q.solved ? (
        <button
          className="button primary"
          onClick={() => send({ type: "next" })}
        >
          继续探险 <ArrowRight size={21} />
        </button>
      ) : (
        <button
          className={
            "text-button" +
            (q.help.level === 2 ? " rabbit-focus rabbit-point" : "")
          }
          onClick={() => q.hint(true)}
        >
          请小兔帮帮忙
        </button>
      )}
    </section>
  );
}
