import island from "../../../godot/adventure/island.json";

export const { plot, items, friends, sights, pond } = island;
export const activities: Partial<Record<Item, string>> = island.play;
export type Item = keyof typeof items;
export type Sight = keyof typeof sights;
export type Friend = keyof typeof friends;
export type Zone = "home" | Friend;
export const friendIds = Object.keys(friends) as Friend[];
export const sightIds = Object.keys(sights) as Sight[];
export const itemIds = Object.keys(items) as Item[];

export function isItem(key: unknown): key is Item {
  return typeof key === "string" && Object.hasOwn(items, key);
}
export function isFriend(key: unknown): key is Friend {
  return typeof key === "string" && Object.hasOwn(friends, key);
}
export function isSight(key: unknown): key is Sight {
  return typeof key === "string" && Object.hasOwn(sights, key);
}
export function isZone(key: unknown): key is Zone {
  return key === "home" || isFriend(key);
}
export function gifts(friend: Friend) {
  return friends[friend].gifts.filter(isItem);
}
export function owner(id: Item) {
  return friendIds.find(
    (friend) => gifts(friend).includes(id) || friends[friend].bonus === id,
  );
}
export function isBonus(id: Item) {
  return friendIds.some((friend) => friends[friend].bonus === id);
}

export type Placement = {
  id: Item;
  col: number;
  row: number;
  flipped: boolean;
};
type Legacy = {
  version: 1;
  step: "water" | "flower" | "wood" | "complete";
  completed: boolean;
};
export type AdventureProgress = {
  version: 2;
  zone: Zone;
  night: boolean;
  gifts: Item[];
  layout: Placement[];
  found: Item[];
  discovered: (Sight | Friend)[];
  previous?: Legacy;
};
export type AdventureAction =
  | { type: "visit"; zone: Zone }
  | { type: "sky" }
  | { type: "notice"; id: Sight | Friend }
  | { type: "receive" | "store" | "flip" | "find"; id: Item }
  | { type: "place"; id: Item; col: number; row: number };

export function createAdventureProgress(): AdventureProgress {
  return {
    version: 2,
    zone: "home",
    night: false,
    gifts: [],
    layout: [
      { id: "cottage", col: 1, row: 0, flipped: false },
      { id: "tree", col: 4, row: 0, flipped: false },
      { id: "chair", col: 1, row: 3, flipped: false },
      { id: "ball", col: 4, row: 3, flipped: false },
    ],
    found: [],
    discovered: [],
  };
}

// 旧冒险的检查点只随备份保留，不推断孩子在新岛上认识过任何字。
function isLegacy(value: unknown): value is Legacy {
  const old = value as Partial<Legacy> | null;
  return (
    old?.version === 1 &&
    typeof old.step === "string" &&
    ["water", "flower", "wood", "complete"].includes(old.step) &&
    typeof old.completed === "boolean" &&
    (old.step !== "complete" || old.completed)
  );
}
export function migrateAdventure(value: unknown) {
  // 补齐尚未加入风景图鉴时的星灯岛进度。
  if (
    value &&
    typeof value === "object" &&
    "version" in value &&
    value.version === 2 &&
    !("discovered" in value)
  )
    return { ...value, discovered: [] };
  if (!isLegacy(value)) return value;
  const { version, step, completed } = value;
  return {
    ...createAdventureProgress(),
    previous: { version, step, completed },
  };
}

export function owns(progress: AdventureProgress, id: Item) {
  const friend = owner(id);
  if (!friend) return true;
  if (isBonus(id))
    return gifts(friend).every((gift) => progress.gifts.includes(gift));
  return progress.gifts.includes(id);
}

export function fits(layout: Placement[], id: Item, col: number, row: number) {
  const size = items[id].size;
  if (
    !Number.isInteger(col) ||
    !Number.isInteger(row) ||
    col < 0 ||
    row < 0 ||
    col + size > plot.width ||
    row + size > plot.height
  )
    return false;
  return layout.every(
    (p) =>
      p.id === id ||
      p.col >= col + size ||
      col >= p.col + items[p.id].size ||
      p.row >= row + size ||
      row >= p.row + items[p.id].size,
  );
}

export function transitionAdventure(
  p: AdventureProgress,
  action: AdventureAction,
): AdventureProgress {
  if (action.type === "visit")
    return isZone(action.zone) && p.zone !== action.zone
      ? { ...p, zone: action.zone }
      : p;
  if (action.type === "sky") return { ...p, night: !p.night };
  if (action.type === "notice") {
    const { id } = action;
    if (isFriend(id) ? p.zone !== id : !isSight(id)) return p;
    if ((id === "day" && p.night) || (id === "dusk" && !p.night)) return p;
    return p.discovered.includes(id)
      ? p
      : { ...p, discovered: [...p.discovered, id] };
  }
  const { id } = action;
  if (!isItem(id)) return p;
  if (action.type === "receive") {
    if (p.zone === "home" || !gifts(p.zone).includes(id) || owns(p, id))
      return p;
    return { ...p, gifts: [...p.gifts, id] };
  }
  if (p.zone !== "home" || !owns(p, id)) return p;
  const old = p.layout.find((obj) => obj.id === id);
  if (action.type === "place") {
    const { col, row } = action;
    if ((old?.col === col && old.row === row) || !fits(p.layout, id, col, row))
      return p;
    return {
      ...p,
      layout: [
        ...p.layout.filter((obj) => obj.id !== id),
        { id, col, row, flipped: old?.flipped ?? false },
      ],
    };
  }
  if (!old) return p;
  switch (action.type) {
    case "store":
      return { ...p, layout: p.layout.filter((obj) => obj.id !== id) };
    case "flip":
      return {
        ...p,
        layout: p.layout.map((obj) =>
          obj.id === id ? { ...obj, flipped: !obj.flipped } : obj,
        ),
      };
    case "find":
      return p.found.includes(id) ? p : { ...p, found: [...p.found, id] };
    default:
      return p;
  }
}

function uniqueItems(list: unknown): list is Item[] {
  return (
    Array.isArray(list) &&
    list.length <= itemIds.length &&
    list.every(isItem) &&
    list.length === new Set(list).size
  );
}

export function isAdventureProgress(
  value: unknown,
): value is AdventureProgress {
  const p = value as AdventureProgress | null;
  if (
    p?.version !== 2 ||
    !isZone(p.zone) ||
    typeof p.night !== "boolean" ||
    !uniqueItems(p.gifts) ||
    p.gifts.some((id) => !owner(id) || isBonus(id)) ||
    !Array.isArray(p.discovered) ||
    p.discovered.length > friendIds.length + sightIds.length ||
    !p.discovered.every((id) => isSight(id) || isFriend(id)) ||
    new Set(p.discovered).size !== p.discovered.length ||
    !uniqueItems(p.found) ||
    p.found.some((id) => !owns(p, id)) ||
    !Array.isArray(p.layout) ||
    !uniqueItems(p.layout.map((obj) => obj?.id))
  )
    return false;
  if (p.previous !== undefined && !isLegacy(p.previous)) return false;
  return p.layout.every(
    (obj) =>
      owns(p, obj.id) &&
      typeof obj.flipped === "boolean" &&
      fits(p.layout, obj.id, obj.col, obj.row),
  );
}
