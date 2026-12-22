import { useMemo, useRef, useState } from "react";
import { SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react";
import { CharacterPicture } from "../../components/CharacterPicture";
import {
  speakCharacter,
  speakGuide,
  speakStory,
} from "../../media/audioEngine";
import { shuffled } from "../../domain/shuffle";
import { Tile, type ActivityStepProps } from "../shared";
import { getBuilderMeta } from "./builderData";
import "./index.css";

const explanations: Record<string, Parameters<typeof speakGuide>[0]> = {
  木: "build-wood",
  氵: "build-water",
  艹: "build-grass",
  口: "build-mouth",
  扌: "build-hand",
  犭: "build-animal",
  虫: "build-insect",
  目: "build-eye",
  "⻊": "build-foot",
  饣: "build-food",
};

type Props = Pick<
  ActivityStepProps,
  "item" | "onSolved" | "effect" | "settings" | "onMuted"
> & {
  /** 0 表示初见；熟悉期按奇偶交替挖空两个部件。 */
  practiceCount?: number;
};

export default function RadicalBuilder(props: Props) {
  return props.item.radicals ? (
    <Builder key={props.item.id} {...props} radicals={props.item.radicals} />
  ) : null;
}
function Builder({
  item,
  onSolved,
  onMuted,
  effect,
  settings,
  practiceCount = 0,
  radicals,
}: Props & { radicals: NonNullable<Props["item"]["radicals"]> }) {
  const { parts, distractor, hint } = radicals;
  const familiar = practiceCount > 0;
  const meta = getBuilderMeta(item);
  const missingIndex = familiar
    ? practiceCount % 2 === 1
      ? meta.meaningPart
      : 1 - meta.meaningPart
    : 1;
  const target = parts[missingIndex];
  const choices = useMemo(
    () =>
      shuffled(
        settings.pace === "gentle"
          ? [target, distractor]
          : [target, distractor, meta.secondDistractor],
      ),
    [distractor, meta.secondDistractor, target, settings.pace],
  );
  const [wrong, setWrong] = useState<string[]>([]);
  const [status, setStatus] = useState<"ready" | "retry" | "done">("ready");
  const [helper, setHelper] = useState("");
  const slot = useRef<HTMLSpanElement>(null);
  const done = status === "done";
  const chosenParts = useMemo(
    () =>
      parts.map((part, index) =>
        done || index !== missingIndex ? part : "？",
      ),
    [done, missingIndex, parts],
  );

  function playAudio(play: () => Promise<boolean>, fallback: string) {
    if (!settings.sound) {
      onMuted?.();
      setHelper("声音关着，和家人一起读“" + fallback + "”");
      return;
    }
    void play().then((ok) => {
      if (!ok) setHelper("请和家人一起读“" + fallback + "”");
    });
  }

  function pick(part: string) {
    if (done) return;
    setHelper("");
    if (part !== target) {
      setWrong([...wrong, part]);
      if (settings.sound) void speakGuide("retry");
      setStatus("retry");
      effect("retry");
      return;
    }
    setStatus("done");
    if (settings.sound)
      void speakGuide(explanations[parts[meta.meaningPart]] ?? "build-done");
    effect("match");
    onSolved();
  }

  return (
    <div className="radical-builder">
      <h1>{familiar ? "拼出这个字" : `拼出「${item.char}」`}</h1>
      {familiar && (
        <div className="radical-builder-tools" aria-label="辅助入口">
          <button
            type="button"
            aria-label={`听${item.char}的读音`}
            onClick={() => playAudio(() => speakCharacter(item.id), item.char)}
          >
            <SpeakerHigh size={19} weight="fill" />
            听读音
          </button>
          <button
            type="button"
            aria-label="听图画和解释"
            onClick={() => playAudio(() => speakStory(item.id), item.meaning)}
          >
            <CharacterPicture item={item} />
            看图和解释
          </button>
          {!settings.sound && (
            <button
              type="button"
              className="radical-builder-help"
              aria-label="声音关着，和家人一起读"
              onClick={() => setHelper(`和家人一起读“${item.char}”`)}
            >
              <SpeakerSlash size={19} />
              静音辅助
            </button>
          )}
        </div>
      )}
      <div
        className={"radical-builder-stage" + (done ? " assembled" : "")}
        data-layout={meta.layout}
      >
        {chosenParts.map((part, index) => (
          <span
            key={index}
            ref={index === missingIndex ? slot : undefined}
            className={
              index === missingIndex && !done
                ? "radical-builder-slot is-empty"
                : "radical-builder-slot is-filled"
            }
            aria-label={`${index === 0 ? "第一个" : "第二个"}部件`}
          >
            {part}
          </span>
        ))}

        {done ? (
          <strong className="radical-builder-target">{item.char}</strong>
        ) : familiar ? null : (
          <strong className="radical-builder-target radical-builder-target-hint">
            {item.char}
          </strong>
        )}
      </div>
      <p
        className={`radical-builder-answer${status === "retry" ? " is-retry" : ""}`}
        role="status"
      >
        {done ? hint : status === "retry" ? "换一块试试看" : meta.teaching}
        {helper && (
          <>
            <br />
            <span>{helper}</span>
          </>
        )}
      </p>
      <div className="radical-builder-options">
        {choices.map((part) => (
          <Tile
            key={part}
            text={part}
            label={`部件${part}`}
            wrong={wrong.includes(part)}
            suggested={wrong.length >= 2 && !done && part === target}
            disabled={done || wrong.includes(part)}
            drop={slot}
            onPick={() => pick(part)}
          />
        ))}
      </div>
    </div>
  );
}
