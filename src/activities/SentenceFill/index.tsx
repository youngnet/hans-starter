import { useRef, useState } from "react";
import { CharacterPicture } from "../../components/CharacterPicture";
import { quizOptions } from "../../domain/questions";
import {
  useQuestion,
  Sentence,
  Tile,
  Listen,
  type ActivityStepProps,
} from "../shared";

export default function SentenceFill(props: ActivityStepProps) {
  const { item } = props;
  const [choices] = useState(() => quizOptions(item, "bud", 3));
  const line = useRef<HTMLDivElement>(null);
  const q = useQuestion(props, "sentence");
  return (
    <>
      <h1>哪个字藏起来了？</h1>
      <div className="fill-picture">
        <CharacterPicture item={item} />
      </div>
      <Listen
        questionId={q.questionId}
        label="听完整句子"
        onClick={() => q.sentence()}
      >
        听句子
      </Listen>
      <div className="journey-fill" ref={line}>
        <Sentence
          item={item}
          highlight={q.highlight}
          hidden={!q.solved}
          onGap={() => q.sentence()}
        />
      </div>
      <div className="journey-options">
        {choices.map((c) => (
          <Tile
            key={c.id}
            text={c.char}
            drop={line}
            label={"填入" + c.char}
            onPick={() => q.choose(c.id, { sentence: true })}
            wrong={q.wrong.includes(c.id)}
            suggested={q.suggest && c.id === item.id}
            disabled={q.solved || q.wrong.includes(c.id)}
          />
        ))}
      </div>
      <p className="journey-hint" role="status">
        {q.notice ||
          (q.solved
            ? item.question
            : q.retry
              ? "再听一遍，换个字试试"
              : "点一个字，或拖到句子里")}
      </p>
    </>
  );
}
