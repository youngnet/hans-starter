import type {
  CharacterData,
  LearningState,
  MasteryStage,
  AppSettings,
} from "../types";
import { byId, course } from "./curriculum";
import { shuffled } from "./shuffle";

export function quizOptions(
  target: CharacterData,
  stage: MasteryStage,
  setting: AppSettings["quizChoices"],
  round: CharacterData[] = [],
) {
  const n =
    setting === "auto"
      ? stage === "bloom"
        ? 4
        : stage === "bud"
          ? 3
          : 2
      : setting;
  const similar =
    n > 2 ? shuffled(target.confusables.map((id) => byId.get(id)!)) : [];
  const pool = shuffled(
    course.filter((c) => c.theme === target.theme && c.id !== target.id),
  );
  const peers = round.filter((c) => c.id !== target.id);
  const options = [target, ...new Set([...peers, ...similar, ...pool])];
  return shuffled(options.slice(0, n));
}

// 家长报告保留每个方向的累计次数，找不同把两个方向合在一起。
export type TwinPair = { left: CharacterData; right: CharacterData };
export function nextTwins(state: LearningState): TwinPair | undefined {
  let best: TwinPair | undefined;
  let max = 1;
  const pending = (a: string, b: string) =>
    (state.confusions[a]?.[b] ?? 0) - (state.reviewedConfusions?.[a]?.[b] ?? 0);
  for (const [id, row] of Object.entries(state.confusions)) {
    for (const other of Object.keys(row)) {
      const count = pending(id, other) + pending(other, id);
      if (count > max) {
        best = { left: byId.get(id)!, right: byId.get(other)! };
        max = count;
      }
    }
  }
  return best;
}
