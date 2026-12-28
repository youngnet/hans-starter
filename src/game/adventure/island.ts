import { byId } from "../../domain/curriculum";
import {
  friendIds,
  friends,
  gifts,
  isFriend,
  isSight,
  sights,
  type Sight,
  itemIds,
  items,
  owns,
  plot,
  fits,
  type AdventureProgress,
  type Friend,
  type Item,
} from "./progress";
import lines from "./voices.json";

export type Lead = keyof typeof lines;
export type Mode = "walk" | "design" | "search";
export type Panel =
  | { kind: "map" | "inventory" }
  | { kind: "book"; discoveries?: boolean }
  | { kind: "sight"; id: Friend | Sight; fromBook?: boolean }
  | { kind: "friend"; who: Friend }
  | { kind: "item"; id: Item; fromBook?: boolean }
  | { kind: "quiz"; id: Item; choices: Item[]; missed?: Item }
  | { kind: "won"; id: Item; bonus?: Item }
  | { kind: "found"; id: Item };

export const voice = (line: Lead) => "island/" + line;
export const entry = (key: Item | Friend | Sight) =>
  isFriend(key) ? friends[key] : isSight(key) ? sights[key] : items[key];
export const letter = (key: Item | Friend | Sight) => byId.get(entry(key).id)!;
export function readings(key: Item | Friend | Sight) {
  const { id, word } = entry(key);
  const { char, words } = letter(key);
  return [
    "letters/" + char.codePointAt(0),
    "words/" + id + "-" + words.indexOf(word),
  ];
}
const rides: Partial<Record<Item, string>> = {
  wheel: "星星摩天轮",
  pony: "木马",
  swing: "月牙秋千",
  balloon: "热气球",
};
export const nameOf = (id: Item) => rides[id] ?? items[id].word;
export function bonusOf(friend: Friend) {
  return friends[friend].bonus as Item;
}
export const giftCount = friendIds.reduce(
  (sum, id) => sum + gifts(id).length,
  0,
);

function random<T>(values: T[]) {
  return values[Math.floor(Math.random() * values.length)];
}

export function choicesFor(id: Item, progress: AdventureProgress) {
  // 初遇给两个选项，之后优先用带回过家的实物复现旧字。
  const count = progress.gifts.length < 2 ? 2 : 3;
  const result = [id];
  const learned = itemIds.filter(
    (other) => other !== id && owns(progress, other),
  );
  while (result.length < count) {
    const pool = learned.filter((other) => !result.includes(other));
    const distractor = random(
      pool.length ? pool : itemIds.filter((other) => !result.includes(other)),
    );
    result.splice(
      Math.floor(Math.random() * (result.length + 1)),
      0,
      distractor,
    );
  }
  return result;
}

export function nextSearch(
  progress: AdventureProgress,
  last?: Item,
): Item | undefined {
  const placed = progress.layout.map((obj) => obj.id);
  const different = placed.filter((id) => id !== last);
  const fresh = different.filter((id) => !progress.found.includes(id));
  return random(fresh.length ? fresh : different.length ? different : placed);
}

export function firstSpace(progress: AdventureProgress, id: Item) {
  const old = progress.layout.find((item) => item.id === id);
  for (let row = 0; row < plot.height; row++) {
    for (let col = 0; col < plot.width; col++) {
      if (old?.row === row && old.col === col) continue;
      if (fits(progress.layout, id, col, row)) return { col, row };
    }
  }
}
