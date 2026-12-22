import { useState } from "react";
import { Image } from "@phosphor-icons/react";
import { CharacterPicture } from "../../components/CharacterPicture";
import { speakCharacter } from "../../media/audioEngine";
import { quizOptions } from "../../domain/questions";
import { useQuestion, Listen, Tile, type ActivityStepProps } from "../shared";
import type { MasteryStage } from "../../types";

export function AudioQuiz(
  props: ActivityStepProps & {
    stage: MasteryStage;
    apple?: { picked: number; total: number };
  },
) {
  const { item, settings } = props;
  const [options] = useState(() =>
    quizOptions(
      item,
      props.stage,
      settings.pace === "gentle" ? 2 : settings.quizChoices,
      props.round,
    ),
  );
  const [hint, setHint] = useState(!settings.sound);
  const q = useQuestion(props, "character");
  return (
    <>
      {props.apple && (
        <div
          className="apple-harvest"
          aria-label={"已摘 " + props.apple.picked + " 个苹果"}
        >
          {Array.from({ length: props.apple.total }, (_, i) => (
            <img
              key={i}
              className={i < props.apple!.picked ? "picked" : ""}
              src="/assets/pictures/ping-fruit.webp"
              alt=""
            />
          ))}
        </div>
      )}
      <h1>{props.apple ? "听一听，帮小兔摘苹果" : "你听到了哪个字？"}</h1>
      <div className="journey-voice">
        <Listen
          questionId={q.questionId}
          label="听题目"
          onClick={() => q.read(() => speakCharacter(item.id), item.word, true)}
        >
          听一听
        </Listen>
        <button
          className="journey-secondary"
          onClick={() => {
            q.helped.current = true;
            setHint(!hint);
            props.effect("hint");
          }}
        >
          <Image size={24} />
          {hint ? "收起图片提示" : "看看图片提示"}
        </button>
      </div>
      {(hint || q.suggest || q.solved || !!q.notice) && (
        <div className="journey-picture-hint">
          <CharacterPicture item={item} />
          <span>{item.word}</span>
        </div>
      )}
      <div className="journey-options">
        {options.map((c) => (
          <Tile
            key={c.id}
            text={c.char}
            label={"答案" + c.char}
            onPick={() => q.choose(c.id, { choices: options.length })}
            wrong={q.wrong.includes(c.id)}
            suggested={q.suggest && c.id === item.id}
            disabled={q.solved || q.wrong.includes(c.id)}
          />
        ))}
      </div>
      <p role="status" className="journey-hint">
        {q.solved
          ? "找到了，“" + item.char + "”！"
          : q.notice || (q.retry ? "没关系，再试一次。" : "")}
      </p>
    </>
  );
}
