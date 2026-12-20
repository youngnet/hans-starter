import { useState } from "react";
import { characters } from "../../domain/catalog";
import { speakCharacter } from "../../media/audioEngine";
import type { CharacterData, LearningState } from "../../types";

const stageNames = { seed: "种子", sprout: "嫩芽", bud: "花苞", bloom: "小花" };

export function GrowthBed({
  state,
  items,
  sound,
}: {
  state: LearningState;
  items?: CharacterData[];
  sound: boolean;
}) {
  const [notice, setNotice] = useState("");
  const recent =
    items?.filter((c) => state.progress[c.id]) ??
    characters
      .filter((c) => state.progress[c.id])
      .sort(
        (a, b) =>
          state.progress[b.id].lastSeenAt - state.progress[a.id].lastSeenAt,
      )
      .slice(0, 4);
  if (!recent.length) return null;
  return (
    <div className="growth-bed" role="group" aria-label="最近长大的汉字">
      {recent.map(({ id, char }, i) => {
        const { stage } = state.progress[id];
        return (
          <button
            key={id}
            aria-label={"听" + char + "的" + stageNames[stage]}
            onClick={async () => {
              setNotice("");
              if (!sound)
                setNotice("声音关着呢，和家人读一读「" + char + "」。");
              else if (!(await speakCharacter(id)))
                setNotice("和家人读一读「" + char + "」。");
            }}
          >
            <svg viewBox="0 0 86 112" aria-hidden="true">
              <ellipse
                cx="43"
                cy="103"
                rx="29"
                ry="7"
                fill="#623e26"
                opacity=".3"
              />
              {stage === "seed" ? (
                <ellipse cx="43" cy="93" rx="17" ry="11" fill="#deae60" />
              ) : (
                <>
                  <path
                    d="M44 101 Q38 67 45 37"
                    stroke="#427748"
                    fill="none"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M42 87 Q10 90 5 60 Q34 58 42 87"
                    fill="#689540"
                    stroke="#456e37"
                    strokeWidth="2"
                  />
                  <path
                    d="M43 75 Q46 47 78 48 Q77 73 43 75"
                    fill="#9ab84e"
                    stroke="#456e37"
                    strokeWidth="2"
                  />
                  <path
                    d="M41 86 L15 67 M45 74 L68 56"
                    stroke="#d9e698"
                    strokeWidth="2"
                  />
                </>
              )}
              {stage === "bloom" &&
                Array.from({ length: 8 }, (_, j) => (
                  <ellipse
                    key={j}
                    cx="43"
                    cy="16"
                    rx="13"
                    ry="16"
                    transform={"rotate(" + j * 45 + " 43 37)"}
                    fill={["#ffc54b", "#ff907a", "#fffaf0", "#fbad52"][i]}
                  />
                ))}
              {stage === "bud" && (
                <path d="M44 62 Q1 24 43 4 Q82 21 44 62" fill="#fa9976" />
              )}
            </svg>
            <strong>{char}</strong>
          </button>
        );
      })}
      {notice && <span role="status">{notice}</span>}
    </div>
  );
}
