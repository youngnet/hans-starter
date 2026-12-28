import { useMemo, useRef, useState } from "react";
import { SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react";
import { CharacterPicture } from "../../components/CharacterPicture";
import {
  speakCharacter,
  speakGuide,
  speakStory,
} from "../../media/audioEngine";
import { useRabbitHelp } from "../useRabbitHelp";
import { Tile, type ActivityStepProps } from "../shared";
import { builderPuzzle, getBuilderMeta } from "./builderData";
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
> &
  Partial<
    Pick<
      ActivityStepProps,
      | "paused"
      | "onExplore"
      | "onNarrated"
      | "helpButton"
      | "saved"
      | "choices"
      | "checkpoint"
      | "onPractice"
    >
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
  onExplore,
  onNarrated,
  helpButton,
  saved,
  choices: planned,
  checkpoint,
  onPractice,
  paused,
  radicals,
}: Props & { radicals: NonNullable<Props["item"]["radicals"]> }) {
  const { parts, hint } = radicals;
  const familiar = practiceCount > 0;
  const meta = getBuilderMeta(item);
  const [{ missingIndex, target, choices }] = useState(() => {
    const puzzle = builderPuzzle(
      item,
      practiceCount,
      settings.pace === "gentle",
    );
    if (
      planned?.length === puzzle.choices.length &&
      puzzle.choices.every((c) => planned.includes(c))
    )
      return { ...puzzle, choices: planned };
    return puzzle;
  });
  const [wrong, setWrong] = useState<string[]>(
    saved?.wrong?.filter((c) => c !== target && choices.includes(c)) ?? [],
  );
  const [status, setStatus] = useState<"ready" | "retry" | "done">(
    saved?.assembled ? "done" : wrong.length ? "retry" : "ready",
  );
  const [helper, setHelper] = useState("");
  const slot = useRef<HTMLSpanElement>(null);
  const guided = useRef(false);
  const [holding, setHolding] = useState(false);
  const done = status === "done";
  const help = useRabbitHelp({
    active: !paused && !done && !holding,
    action: wrong.length,
    button: helpButton,
    lastChoice: choices.length - wrong.length === 1,
    onHelp(level) {
      if (level >= 2) {
        guided.current = true;
        onPractice?.(false);
      }
      if (level === 2 && settings.sound) void speakGuide("build");
    },
  });
  const example = wrong.length >= 2 || help.level === 3;
  const chosenParts = useMemo(
    () =>
      parts.map((part, index) =>
        done || index !== missingIndex ? part : "？",
      ),
    [done, missingIndex, parts],
  );

  function playAudio(play: () => Promise<boolean>, fallback: string) {
    help.reset();
    if (done) onExplore?.();
    if (!settings.sound) {
      onMuted?.();
      setHelper("声音关着，看看「" + fallback + "」");
      return;
    }
    void play().then((ok) => {
      if (!ok) setHelper("看看「" + fallback + "」");
    });
  }

  function pick(part: string) {
    if (done || paused || wrong.includes(part)) return;
    setHelper("");
    if (part !== target) {
      setWrong([...wrong, part]);
      checkpoint?.({ type: "wrong", choice: part });
      onPractice?.(false);
      if (settings.sound) void speakGuide("retry");
      setStatus("retry");
      effect("retry");
      return;
    }
    setStatus("done");
    onPractice?.(!wrong.length && !guided.current);
    if (settings.sound)
      void speakGuide(explanations[parts[meta.meaningPart]] ?? "build-done", {
        onEnded: onNarrated,
      });
    effect("match");
    onSolved();
  }

  return (
    <div
      className="radical-builder"
      data-help={done ? 0 : help.level}
      onPointerDown={help.reset}
    >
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
              aria-label="看样字"
              onClick={() => setHelper(`找找「${item.char}」少了哪一块`)}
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
                ? "radical-builder-slot is-empty" +
                  (wrong.length || help.level ? " rabbit-focus" : "") +
                  (help.level === 2 ? " rabbit-point" : "")
                : "radical-builder-slot is-filled"
            }
            aria-label={`${index === 0 ? "第一个" : "第二个"}部件`}
          >
            {part}
          </span>
        ))}

        {done ? (
          <strong className="radical-builder-target">{item.char}</strong>
        ) : familiar && !example ? null : (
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
            suggested={example && !done && part === target}
            disabled={done || wrong.includes(part)}
            drop={slot}
            onHold={setHolding}
            onPick={() => pick(part)}
          />
        ))}
      </div>
    </div>
  );
}
