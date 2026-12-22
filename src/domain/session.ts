import type { AppSettings, CharacterData, LearningState } from "../types";
import { shuffled } from "./shuffle";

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
