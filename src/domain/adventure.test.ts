import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import {
  createAdventureProgress,
  fits,
  friendIds,
  friends,
  gifts,
  isAdventureProgress,
  isBonus,
  isItem,
  itemIds,
  items,
  pond,
  sightIds,
  owner,
  owns,
  transitionAdventure,
  type AdventureAction,
  type Item,
} from "../game/adventure/progress";
import {
  bonusOf,
  choicesFor,
  entry,
  firstSpace,
  giftCount,
  letter,
  nextSearch,
  reading,
  wordTrack,
  voice,
} from "../game/adventure/island";
import lines from "../game/adventure/voices.json";
import { record } from "./scheduler";
import { snapshotReducer } from "./snapshotReducer";
import { createSnapshot, parseBackup, type AppSnapshot } from "./storage";

const decode = (value: unknown) => parseBackup(JSON.stringify(value));
const play = (snapshot: AppSnapshot, action: AdventureAction) =>
  snapshotReducer(snapshot, { type: "adventure", action, at: 100 });

it("只能领取本岛的小礼物，每位朋友的第三件礼物解锁一座设施", () => {
  const original = createSnapshot();
  original.learning = record(original.learning, "feng", "independent", 10);
  let current = original;
  expect(current.adventure.layout).toHaveLength(4);
  expect(play(current, { type: "receive", id: "mill" })).toBe(current);
  expect(play(current, { type: "visit", zone: "home" })).toBe(current);
  for (const zone of friendIds) {
    current = play(current, { type: "visit", zone });
    const bonus = bonusOf(zone);
    expect(isBonus(bonus)).toBe(true);
    for (const id of itemIds.filter((id) => !gifts(zone).includes(id))) {
      expect(play(current, { type: "receive", id })).toBe(current);
    }
    expect(play(current, { type: "store", id: "ball" })).toBe(current);
    for (const id of gifts(zone)) {
      expect(owns(current.adventure, bonus)).toBe(false);
      expect(owner(id)).toBe(zone);
      current = play(current, { type: "receive", id });
      expect(owns(current.adventure, id)).toBe(true);
      expect(play(current, { type: "receive", id })).toBe(current);
      expect(decode(current)).toEqual(current);
    }
    expect(owns(current.adventure, bonus)).toBe(true);
    expect(current.adventure.gifts).not.toContain(bonus);
  }
  expect(current.adventure.gifts).toHaveLength(giftCount);
  expect(itemIds.every((id) => owns(current.adventure, id))).toBe(true);
  expect(current.learning).toBe(original.learning);
  expect(current.scenes).toBe(original.scenes);
  expect(current.stamps).toBe(original.stamps);
  expect(current.daily).toBe(original.daily);
});

it("家园可搬动、翻转、收纳、寻找和切换昼夜，空格和重叠格都不会错记", () => {
  const original = createSnapshot();
  let current = original;
  for (const [id, col, row] of [
    ["car", 0, 0],
    ["ball", -1, 0],
    ["ball", 2, 0.4],
    ["ball", 6, 0],
    ["ball", 0, 5],
    ["ball", 1, 0],
    ["chair", 2, 1],
    ["ball", 4, 3],
    ["cottage", 5, 0],
    ["cottage", 3, 2],
    ["cottage", 3, 0],
    ["cottage", 2, 4],
  ] as const) {
    expect(play(current, { type: "place", id, col, row })).toBe(current);
  }
  current = play(current, { type: "sky" });
  expect(current.adventure.night).toBe(true);
  current = play(current, { type: "flip", id: "cottage" });
  current = play(current, { type: "place", id: "cottage", col: 2, row: 0 });
  expect(current.adventure.layout.at(-1)).toEqual({
    id: "cottage",
    col: 2,
    row: 0,
    flipped: true,
  });
  current = play(current, { type: "store", id: "ball" });
  for (const type of ["store", "flip", "find"] as const) {
    expect(play(current, { type, id: "ball" })).toBe(current);
  }
  const spot = firstSpace(current.adventure, "ball")!;
  current = play(current, { type: "place", id: "ball", ...spot });
  current = play(current, { type: "find", id: "ball" });
  expect(play(current, { type: "find", id: "ball" })).toBe(current);
  expect(current.adventure.found).toEqual(["ball"]);
  current = play(current, { type: "store", id: "ball" });
  expect(decode(current)).toEqual(current);
  expect(current.learning).toBe(original.learning);
  expect(original.adventure).toEqual(createAdventureProgress());
});

it("允许收起全部物件，放满二十件后也能找到每一件", () => {
  let p = createAdventureProgress();
  for (const zone of friendIds) {
    p = transitionAdventure(p, { type: "visit", zone });
    for (const id of gifts(zone))
      p = transitionAdventure(p, { type: "receive", id });
  }
  p = transitionAdventure(p, { type: "visit", zone: "home" });
  for (const { id } of p.layout)
    p = transitionAdventure(p, { type: "store", id });
  expect(nextSearch(p)).toBeUndefined();
  const largeFirst = [...itemIds].sort((a, b) => items[b].size - items[a].size);
  for (const id of largeFirst) {
    const space = firstSpace(p, id)!;
    expect(fits(p.layout, id, space.col, space.row)).toBe(true);
    p = transitionAdventure(p, { type: "place", id, ...space });
  }
  expect(p.layout).toHaveLength(20);
  let last: Item | undefined;
  for (let i = 0; i < 20; i++) {
    const id = nextSearch(p, last)!;
    expect(id).not.toBe(last);
    p = transitionAdventure(p, { type: "find", id });
    last = id;
  }
  expect([...p.found].sort()).toEqual([...itemIds].sort());
  expect(isAdventureProgress(p)).toBe(true);
});

describe("冒险存档校验", () => {
  const snapshot = createSnapshot();
  const { adventure, ...old } = snapshot;
  it("旧 v3 补初始庭院。保留有效的旧任务检查点，不赠送新物品", () => {
    expect(decode(old)).toEqual(snapshot);
    for (const step of ["water", "flower", "wood", "complete"]) {
      const previous = { version: 1, step, completed: step === "complete" };
      const migrated = decode({ ...old, adventure: previous });
      expect(migrated).toEqual({
        ...snapshot,
        adventure: { ...adventure, previous },
      });
      expect(decode(migrated)).toEqual(migrated);
    }
  });
  it("不把损坏的进度当作空白存档，不接受跨越解锁条件、重叠、重复或不可用的标识", () => {
    for (const invalid of [
      null,
      [],
      {},
      { version: 1, step: "complete", completed: false },
      { version: 1, step: "bad", completed: true },
      { ...adventure, version: 3 },
      { ...adventure, previous: {} },
      { ...adventure, previous: adventure },
      { ...adventure, zone: "toString" },
      { ...adventure, night: 1 },
      { ...adventure, gifts: ["toString"] },
      { ...adventure, gifts: ["apple", "apple"] },
      { ...adventure, gifts: ["chair"] },
      { ...adventure, gifts: ["wheel"] },
      { ...adventure, discovered: ["door"] },
      { ...adventure, discovered: ["gate", "gate"] },
      { ...adventure, found: ["wheel"] },
      { ...adventure, found: ["tree", "tree"] },
      ...[
        null,
        {},
        { id: "__proto__" },
        adventure.layout[0],
        { id: "wheel", col: 2, row: 2, flipped: false },
        { id: "car", col: 1, row: 1, flipped: true },
        { id: "car", col: 5.5, row: 3, flipped: false },
        { id: "car", col: 4, row: 1, flipped: 1 },
      ].map((obj) => ({
        ...adventure,
        gifts: ["car"],
        layout: [...adventure.layout, obj],
      })),
    ])
      expect(decode({ ...old, adventure: invalid })).toBeNull();
  });
});

it("地图、汉字、词语和本地音频一一对应，选择题有唯一正确项", () => {
  expect(giftCount).toBe(12);
  expect(new Set(itemIds.map((id) => letter(id).char)).size).toBe(
    itemIds.length,
  );
  for (const who of friendIds) {
    expect(friends[who].spots).toHaveLength(gifts(who).length);
    expect(gifts(who)).toHaveLength(3);
    expect(isItem(bonusOf(who))).toBe(true);
  }
  function local(track: string) {
    expect(existsSync("public/audio/" + track + ".m4a"), track).toBe(true);
  }
  for (const line of Object.keys(lines))
    local(voice(line as keyof typeof lines));
  for (const { id, word } of Object.values(pond)) local(wordTrack(id, word));
  const all = [...itemIds, ...friendIds, ...sightIds];
  expect(reading("mill")).toBe("island/words/feng-0");
  expect(new Set(all.map((key) => letter(key).char)).size).toBe(37);
  for (const key of all) {
    expect(letter(key).words).toContain(entry(key).word);
    expect(entry(key).word).toContain(letter(key).char);
    local(reading(key));
    local("stories/" + entry(key).id);
    if (isItem(key)) {
      const choices = choicesFor(key, createAdventureProgress());
      expect(choices).toContain(key);
      expect(new Set(choices).size).toBe(choices.length);
    }
  }
});

it("风景和遇见朋友只记录发现，昼夜和区域不符的事件不计，备份兼容早期星灯岛", () => {
  const snapshot = createSnapshot();
  const { discovered, ...first } = snapshot.adventure;
  expect(discovered).toEqual([]);
  expect(decode({ ...snapshot, adventure: first })).toEqual(snapshot);
  expect(play(snapshot, { type: "notice", id: "fox" })).toBe(snapshot);
  expect(play(snapshot, { type: "notice", id: "dusk" })).toBe(snapshot);
  let s = play(snapshot, { type: "notice", id: "road" });
  expect(play(s, { type: "notice", id: "road" })).toBe(s);
  s = play(s, { type: "visit", zone: "deer" });
  s = play(s, { type: "notice", id: "deer" });
  expect(s.adventure.discovered).toEqual(["road", "deer"]);
  expect(s.learning).toBe(snapshot.learning);
  expect(decode(s)).toEqual(s);
});
