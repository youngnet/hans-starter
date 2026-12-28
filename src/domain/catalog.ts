import rows from "../data/characters.json?catalog";
import stories from "../data/books.json";
import type { LearningState } from "../types";

export const characters = rows.map(
  ([id, char, level, theme, strokes, parts]) => ({
    id,
    char,
    level,
    theme,
    strokes,
    buildable: !!parts,
    radicals: parts ? { parts: parts[0], distractor: parts[1] } : undefined,
  }),
);
export type CatalogItem = (typeof characters)[number];
export const catalogById = new Map(characters.map((item) => [item.id, item]));
export const catalogByChar = new Map(characters.map((c) => [c.char, c]));
// 章内保留故事的引字顺序，课外出现的字不会自动调级。
export const bookJourney = stories
  .flatMap((b) => Array.from(b.focus, (c) => catalogByChar.get(c)!))
  .sort((a, b) => a.level - b.level);
export const course = [...new Set([...bookJourney, ...characters])].sort(
  (a, b) => a.level - b.level,
);
export const chapters = [
  "晨光山水径",
  "字根魔法林",
  "烟火小镇街",
  "四季观星台",
];
export const stations = chapters.flatMap((name, i) => {
  const level = i + 1;
  const rest = course.filter((c) => c.level === level);
  const result: {
    level: number;
    name: string;
    items: CatalogItem[];
    number: number;
  }[] = [];
  while (rest.length) {
    result.push({
      level,
      name,
      number: result.length + 1,
      items: rest.splice(0, rest.length === 4 ? 2 : 3),
    });
  }
  return result;
});

export function familiar(state: LearningState, id: string) {
  return (
    state.progress[id]?.completedAt !== undefined ||
    state.parentKnown.includes(id)
  );
}

export function trailProgress(state: LearningState) {
  const index = stations.findIndex((s) =>
    s.items.some((c) => !familiar(state, c.id)),
  );
  const completed = index < 0 ? stations.length : index;
  const current = stations[completed];
  return {
    completed,
    current,
    remaining: current?.items.filter((c) => !familiar(state, c.id)) ?? [],
  };
}
