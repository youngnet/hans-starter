import type { CharacterData, LearningState } from "../types";
import { shuffled } from "./shuffle";

export type SessionStep = {
  kind: "intro" | "build" | "stroke" | "word" | "quiz" | "fill" | "pair";
  item: CharacterData;
};

export function planSession(
  items: CharacterData[],
  enableStroke: boolean,
  state?: LearningState,
): SessionStep[] {
  const familiar = (c: CharacterData) =>
    ["bud", "bloom"].includes(state?.progress[c.id]?.stage ?? "seed");
  const intro = items.filter((c) => !familiar(c));
  const practice = items
    .slice()
    .sort(
      (a, b) =>
        Number(familiar(a)) - Number(familiar(b)) ||
        Number(!!state?.progress[a.id]?.strokeCompleted) -
          Number(!!state?.progress[b.id]?.strokeCompleted),
    );
  // 分散动手环节，优先让每个熟字都有跨天填空进阶机会。
  const hands = practice.slice(0, 2);
  const quiz = shuffled(items);
  if (quiz.length > 1 && quiz[0] === hands.at(-1)) quiz.push(quiz.shift()!);
  if (quiz.length > 2 && quiz.every((item, i) => item === items[i]))
    [quiz[1], quiz[2]] = [quiz[2], quiz[1]];
  const fill = items.filter(familiar);
  if (!fill.length && items.length)
    fill.push(items.find((c) => c !== quiz.at(-1)) ?? items[0]);
  return [
    ...intro.map<SessionStep>((item) => ({ kind: "intro", item })),
    ...hands.map<SessionStep>((item) => ({
      kind: item.radicals ? "build" : enableStroke ? "stroke" : "word",
      item,
    })),
    ...quiz.map<SessionStep>((item) => ({ kind: "quiz", item })),
    ...fill.map<SessionStep>((item) => ({ kind: "fill", item })),
  ];
}
