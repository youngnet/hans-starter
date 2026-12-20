import { expect, it } from "vitest";
import { course } from "./curriculum";
import { createSnapshot, parseBackup } from "./storage";
import { record, markKnown } from "./scheduler";
import {
  accessories,
  landmarks,
  toggleAccessory,
  unlockGarden,
} from "./garden";
import { chapterEnds, stampStation, route, upcoming } from "./trail";

const decode = (v: unknown) => parseBackup(JSON.stringify(v));
it("保留第一版 v3 的学习记录与穿戴，之后只写衣橱", () => {
  const snap = createSnapshot();
  snap.learning = record(snap.learning, "ri", "independent", 12);
  const { wardrobe, gardenDecor, magicDiscoveries, ...old } = snap;
  const restored = decode({
    ...old,
    flowerEquipped: true,
    flowerUnlocked: true,
  });
  expect(restored?.learning).toEqual(snap.learning);
  expect(restored?.wardrobe).toEqual({
    unlocked: ["flower"],
    equipped: { neck: "flower" },
  });
  expect(restored).not.toHaveProperty("flowerEquipped");
  expect(decode(restored)).toEqual(restored);
  expect(
    decode({ ...old, flowerEquipped: true, flowerUnlocked: false }),
  ).toBeNull();
  expect(
    decode({
      ...old,
      version: 2,
      flowerEquipped: false,
      flowerUnlocked: false,
    }),
  ).toBeNull();
});
it("按连续完成的站领配饰，按不同的熟字数种地标，不因撤销或复习回收、重发", () => {
  const s = createSnapshot();
  s.learning = record(s.learning, "ri", "exposure", 1);
  expect(unlockGarden(s)).toBe(s);
  const ids = course.slice(3, 6).map((c) => c.id);
  s.learning = markKnown(s.learning, ids, true);
  const first = unlockGarden(s);
  expect(first.gardenDecor).toEqual(["flowers"]);
  expect(first.wardrobe.unlocked).toEqual([]);
  const all = course.map((c) => c.id);
  const grown = unlockGarden({
    ...first,
    learning: markKnown(s.learning, all, true),
  });
  expect(grown.gardenDecor).toHaveLength(10);
  expect(grown.wardrobe.unlocked).toHaveLength(14);
  expect(grown.gardenDecor).toEqual(landmarks.map((d) => d.id));
  expect(route.flatMap((s) => (s.accessory ? [s.accessory] : []))).toEqual(
    accessories,
  );
  expect(upcoming(4, {}, ["flower"])).toEqual({ distance: 1, prize: "小草帽" });
  expect(unlockGarden(grown)).toBe(grown);
  const revoked = { ...grown, learning: markKnown(grown.learning, all, false) };
  expect(unlockGarden(revoked)).toBe(revoked);
  expect(decode(revoked)).toEqual(revoked);
});
it("只能穿已解锁的配饰，三槽位独立替换、摘下", () => {
  const s = createSnapshot();
  expect(toggleAccessory(s, "straw")).toBe(s);
  s.learning = markKnown(
    s.learning,
    course.map((c) => c.id),
    true,
  );
  let next = unlockGarden(s);
  for (const id of ["straw", "flower", "pinwheel", "scarf"] as const)
    next = toggleAccessory(next, id);
  expect(next.wardrobe.equipped).toEqual({
    head: "straw",
    neck: "scarf",
    held: "pinwheel",
  });
  next = toggleAccessory(next, "straw");
  expect(next.wardrobe.equipped).toEqual({ neck: "scarf", held: "pinwheel" });
  expect(decode(next)).toEqual(next);
});
it("拒绝错误槽位、重复或未知的配饰、地标及发现卡", () => {
  const snap = createSnapshot();
  for (const wardrobe of [
    { unlocked: [], equipped: { head: "straw" } },
    { unlocked: ["flower"], equipped: { head: "flower" } },
    { unlocked: ["flower"], equipped: { tail: "flower" } },
    { unlocked: ["flower", "flower"], equipped: {} },
    { unlocked: ["unknown"], equipped: {} },
  ])
    expect(decode({ ...snap, wardrobe })).toBeNull();
  for (const patch of [
    { gardenDecor: ["flowers", "flowers"] },
    { gardenDecor: ["unknown"] },
    { magicDiscoveries: ["休", "休"] },
    { magicDiscoveries: ["未知"] },
  ])
    expect(decode({ ...snap, ...patch })).toBeNull();
});

it("四座章末大站按连续进度开放，只有亲手盖章才保存日期，备份只接受有效站号", () => {
  expect(chapterEnds.map((end) => end.position)).toEqual([14, 41, 71, 101]);
  let s = createSnapshot();
  for (const end of chapterEnds) {
    const letters = route
      .slice(0, end.position)
      .flatMap((stop) => stop.items.map((item) => item.id));
    s.learning = markKnown(s.learning, letters.slice(1), true);
    s.learning = markKnown(s.learning, [letters[0]], false);
    expect(stampStation(s, end.position, 123)).toBe(s);
    s.learning = markKnown(s.learning, [letters[0]], true);
    expect(s.stamps["station-" + end.position]).toBeUndefined();
    expect(stampStation(s, end.position - 1, 123)).toBe(s);
    s = stampStation(s, end.position, 123);
    expect(s.stamps["station-" + end.position]).toBe(123);
    expect(stampStation(s, end.position, 345)).toBe(s);
    expect(decode(s)).toEqual(s);
  }
  expect(s.learning.badges).toEqual({});
  expect(decode({ ...s, stamps: { "station-17": 123 } })).toBeNull();
});
