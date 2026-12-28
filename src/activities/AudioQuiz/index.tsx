import { useState } from "react";
import { Image } from "@phosphor-icons/react";
import { CharacterPicture } from "../../components/CharacterPicture";
import { byId } from "../../domain/curriculum";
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
  const [options] = useState(
    () =>
      props.choices?.map((id) => byId.get(id)!) ??
      quizOptions(
        item,
        props.stage,
        settings.pace === "gentle" ? 2 : settings.quizChoices,
        props.round,
      ),
  );
  const [hint, setHint] = useState(props.saved?.assistance === "picture");
  const q = useQuestion(props, "character", options.length);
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
      <h1>
        {q.sample
          ? "找个一样的字"
          : props.apple
            ? "听一听，帮小兔摘苹果"
            : "你听到了哪个字？"}
      </h1>
      <div className="journey-voice">
        {q.sample ? (
          <div className="rabbit-sample" aria-label={"样字" + item.char}>
            <CharacterPicture item={item} />
            <strong>{item.char}</strong>
          </div>
        ) : (
          <>
            <Listen questionId={q.questionId} label="听题目" onClick={q.replay}>
              听一听
            </Listen>
            <button
              className={
                "journey-secondary" +
                (q.help.level >= 2 ? " rabbit-focus rabbit-point" : "")
              }
              onClick={() => {
                q.help.reset();
                if (!q.solved) q.hint(false);
                setHint(!hint);
                props.effect("hint");
              }}
            >
              <Image size={24} />
              {hint ? "收起图片提示" : "看看图片提示"}
            </button>
          </>
        )}
      </div>
      <div
        className="journey-options"
        data-help={q.solved ? 0 : q.help.level}
        data-choices={options.length}
        aria-busy={q.waiting}
      >
        {options.map((c) => (
          <Tile
            key={c.id}
            text={c.char}
            label={"答案" + c.char}
            onPick={() => q.choose(c.id, { choices: options.length })}
            wrong={q.wrong.includes(c.id)}
            suggested={(q.suggest || q.solved) && c.id === item.id}
            disabled={q.waiting || q.solved || q.wrong.includes(c.id)}
          />
        ))}
      </div>
      <div className="quiz-hint-space">
        {!q.sample && (hint || q.solved) && (
          <div className="journey-picture-hint">
            <CharacterPicture item={item} />
            <span>{item.word}</span>
          </div>
        )}
      </div>
      <p role="status" className="journey-hint">
        {q.solved
          ? "找到了，“" + item.char + "”！"
          : q.notice ||
            (q.suggest ? item.word : q.retry ? "没关系，再试一次。" : "")}
      </p>
    </>
  );
}
