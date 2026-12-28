import type { AppSettings, CharacterData, LearningState } from "../types";
import { shuffled } from "./shuffle";
import { builderPuzzle } from "../activities/RadicalBuilder/builderData";
import { nextTwins, quizOptions } from "./questions";
import { roundConfig, type DailyRound, type PlannedStep } from "./daily";

export type SessionStep = {
  kind: "intro" | "build" | "stroke" | "quiz" | "fill" | "pair";
  item: CharacterData;
};

export function planSession(
  items: CharacterData[],
  pace: AppSettings["pace"],
  state?: LearningState,
): SessionStep[] {
  const familiar = (c: CharacterData) =>
    ["bud", "bloom"].includes(state?.progress[c.id]?.stage ?? "seed");
  const steps: SessionStep[] = [];
  for (const item of items) {
    if (!familiar(item)) steps.push({ kind: "intro", item });
    steps.push({ kind: item.radicals ? "build" : "stroke", item });
  }
  // 每个字都要有自己的辨认记录，不用看卡或点亮代替答题。
  const mixed = shuffled(items);
  if (mixed.length > 1 && mixed[0] === items.at(-1)) mixed.push(mixed.shift()!);
  for (const item of mixed) steps.push({ kind: "quiz", item });
  const fill = mixed.find(familiar);
  if (pace === "steady" && fill) steps.push({ kind: "fill", item: fill });
  return steps;
}

// 完整字库仅在进入学习页时加载，一次性确定本轮的题序和每个选项的位置。
export function planDailyRound(
  id: string,
  items: CharacterData[],
  settings: AppSettings,
  state: LearningState,
): DailyRound {
  const twins = nextTwins(state);
  const steps = planSession(items, settings.pace, state).map(
    ({ kind, item }): PlannedStep => {
      const { id } = item;
      const progress = state.progress[id];
      const gentle = settings.pace === "gentle";
      switch (kind) {
        case "intro":
          return {
            id,
            kind,
            short:
              progress?.lastResult === "independent" ||
              progress?.lastResult === "assisted",
          };
        case "build": {
          const practice = progress?.buildCount ?? 0;
          return {
            id,
            kind,
            practice,
            choices: builderPuzzle(item, practice, gentle).choices,
          };
        }
        case "quiz":
        case "fill": {
          const choices =
            kind === "fill"
              ? quizOptions(item, "bud", 3)
              : quizOptions(
                  item,
                  progress?.stage ?? "seed",
                  gentle ? 2 : settings.quizChoices,
                  items,
                );
          return { id, kind, choices: choices.map((c) => c.id) };
        }
        case "stroke":
          return { id, kind };
        case "pair":
          throw new Error("图片配对不属于每日任务");
      }
    },
  );
  return {
    id,
    origin: "home",
    config: roundConfig(settings),
    ids: items.map((c) => c.id),
    steps,
    index: 0,
    progress: {},
    twins: twins && [twins.left.id, twins.right.id],
    mistakes: [],
    revisit: items.filter((c) => !!state.progress[c.id]).map((c) => c.id),
  };
}
