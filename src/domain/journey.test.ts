import { describe, expect, it } from "vitest";
import { course } from "./curriculum";
import { books, bookJourney, unlockBooks } from "./books";
import * as storage from "./storage";
import * as scheduler from "./scheduler";
import * as curriculum from "./curriculum";
import { route, upcoming } from "./trail";
import { planSession } from "./session";

const day = 86_400_000;
const noon = new Date(2026, 0, 1, 12).getTime();
const { dailyJourney, record, markKnown, dueItems } = scheduler;
function completeRound(
  s: ReturnType<typeof storage.createSnapshot>["learning"],
  items: typeof course,
  now: number,
) {
  const initial = s;
  for (const { item, kind } of planSession(items, "steady", s)) {
    const result =
      kind === "intro"
        ? "exposure"
        : kind === "build" || kind === "stroke"
          ? kind
          : "independent";
    s = record(s, item.id, result, now, {
      sentence: kind === "fill",
      choices: initial.progress[item.id]?.stage === "bloom" ? 4 : 2,
    });
  }
  return s;
}
describe("新花园", () => {
  it("沿线展示所有绘本与场景，首页给出下个惊喜的距离", () => {
    expect(route.flatMap((s) => (s.book ? [s.book] : []))).toEqual(books);
    expect(route.filter((s) => s.scene)).toHaveLength(5);
    expect(upcoming(0, {}, [])).toEqual({ distance: 2, prize: "小花胸针" });
    expect(upcoming(2, {}, ["flower"])).toEqual({
      distance: 1,
      prize: "绘本来信",
    });
    expect(upcoming(101, {}, ["flower"])).toBeUndefined();
  });
  it("只接受 v3 备份，跟读开关随存档保存", () => {
    const snap = storage.createSnapshot();
    expect(snap.version).toBe(3);
    expect(snap.settings.enableSpeakAlong).toBe(true);
    snap.settings.enableSpeakAlong = false;
    expect(storage.parseBackup(JSON.stringify(snap))).toEqual(snap);
    expect(
      storage.parseBackup(JSON.stringify({ ...snap, version: 2 })),
    ).toBeNull();
  });
  it("分章保留绘本顺序，101 站覆盖 300 个不重复的字", () => {
    expect(
      bookJourney
        .slice(0, 9)
        .map((c) => c.char)
        .join(""),
    ).toBe("日水山下大上月小三");
    const stations = curriculum.stations;
    expect(
      [1, 2, 3, 4].map(
        (level) => stations.filter((s) => s.level === level).length,
      ),
    ).toEqual([14, 27, 30, 30]);
    expect(
      stations.every(
        (s) =>
          [2, 3].includes(s.items.length) &&
          s.items.every((c) => c.level === s.level),
      ),
    ).toBe(true);
    expect(
      new Set(stations.flatMap((s) => s.items.map((c) => c.id))).size,
    ).toBe(300);
    expect(course).toEqual(bookJourney);
  });
  it("认过字卡就离开不会通关，续学和复习不会跳站，已走过的路不因失误倒退", () => {
    let v = storage.createSnapshot();
    for (const c of course.slice(0, 9))
      v.learning = record(v.learning, c.id, "exposure", noon);
    expect(unlockBooks(v).books).toEqual({});
    expect(curriculum.trailProgress(v.learning).completed).toBe(0);
    expect(
      dailyJourney(course, v.learning, 1, noon).map((c) => c.char),
    ).toEqual(["日", "水", "山"]);
    for (const c of course.slice(0, 9))
      v.learning = record(v.learning, c.id, "assisted", noon);
    v.learning = record(v.learning, "ri", "incorrect", noon + 1);
    expect(curriculum.trailProgress(v.learning).completed).toBe(3);
    expect(Object.keys(unlockBooks(v).books)).toEqual([books[0].id]);
  });
  it("家长跳过不伪造记录，期间练习后撤销仍保留真实阶段", () => {
    let s = markKnown(storage.createSnapshot().learning, ["ri", "shui"], true);
    expect(s.progress).toEqual({});
    s = record(s, "ri", "independent", noon);
    expect(s.progress.ri.stage).toBe("sprout");
    expect(dueItems(course, s, noon + day)).toEqual([]);
    s = markKnown(s, ["ri", "shui"], false);
    expect(dueItems(course, s, noon + day).map((c) => c.id)).toEqual(["ri"]);
    expect(s.progress.shui).toBeUndefined();
  });
  it("单独描红会初始化合法记录，保留有上限的单字轨迹，不凭描红解锁", () => {
    const snap = storage.createSnapshot();
    let s = scheduler.recordStrokeComplete(snap.learning, "ri", noon);
    expect(s.progress.ri).toMatchObject({
      strokeCompleted: true,
      independentCount: 0,
    });
    expect(curriculum.trailProgress(s).completed).toBe(0);
    for (let i = 1; i <= 20; i++) s = record(s, "ri", "assisted", noon + i);
    expect(s.progress.ri.history).toHaveLength(12);
    expect(s.progress.ri.assistedCount).toBe(20);
    expect(
      storage.parseBackup(JSON.stringify({ ...snap, learning: s }))?.learning,
    ).toEqual(s);
  });
  it("三新字最多九步、每字都有辨认、熟字跳过初遇且保留进阶机会", () => {
    const items = course.slice(0, 3);
    const steps = planSession(items, "steady");
    expect(steps).toHaveLength(9);
    expect(steps.filter((s) => s.kind === "quiz")).toHaveLength(3);
    let s = storage.createSnapshot().learning;
    for (const c of items)
      for (const t of [0, day]) s = record(s, c.id, "independent", t);
    const review = planSession(items, "steady", s);
    expect(review.some((step) => step.kind === "intro")).toBe(false);
    expect(review.filter((step) => step.kind === "fill")).toHaveLength(1);
    expect(
      planSession(items.slice(0, 2), "gentle", s).some(
        (step) => step.kind === "fill",
      ),
    ).toBe(false);
  });
  it("稳定记忆进入 60、90、180 天抽查，失误后立即巩固", () => {
    let s = storage.createSnapshot().learning;
    let t = noon;
    for (const interval of [1, 2, 4, 7, 15, 30, 60, 90, 180, 180]) {
      s = record(s, "ri", "independent", t, { sentence: true });
      expect(s.progress.ri.dueAt).toBe(t + interval * day);
      t += interval * day;
    }
    s = record(s, "ri", "incorrect", t);
    expect(s.progress.ri.dueAt).toBe(t);
    expect(s.progress.ri.intervalDays).toBeLessThanOrEqual(7);
  });
  it("每天一轮，积压时安排巩固日，保留手动路线，不让已到期字一直等", () => {
    let s = storage.createSnapshot().learning;
    let maxLate = 0;
    for (let d = 0; d < 365; d++) {
      const now = noon + d * day;
      const batch = dailyJourney(course, s, 3, now);
      s = completeRound(s, batch, now);
      for (const c of dueItems(course, s, now))
        maxLate = Math.max(maxLate, (now - s.progress[c.id].dueAt) / day);
    }
    expect(Object.keys(s.progress).length).toBeGreaterThanOrEqual(120);
    expect(maxLate).toBeLessThanOrEqual(10);
    expect(curriculum.trailProgress(s).remaining.length).toBeGreaterThan(0);
  });
  it("多次都需要陪读时仍可继续接触新字", () => {
    let s = storage.createSnapshot().learning;
    for (let i = 0; i < 9; i++) s = record(s, course[i].id, "assisted", noon);
    expect(
      dailyJourney(course, s, 3, noon + 2 * day).every(
        (c) => !!s.progress[c.id],
      ),
    ).toBe(true);
    expect(
      dailyJourney(course, s, 3, noon + 4 * day).some((c) => !s.progress[c.id]),
    ).toBe(true);
  });
  it("一年按天推荐加两次可选摘苹果，不超限、不重复，全部字和绘本可到达", () => {
    let v = storage.createSnapshot();
    const reached = [];
    for (let d = 0; d < 365; d++) {
      const now = noon + d * day;
      const items = dailyJourney(course, v.learning, 3, now);
      expect(new Set(items).size).toBe(items.length);
      expect(items.length).toBeLessThanOrEqual(3);
      v.learning = completeRound(v.learning, items, now);
      for (let i = 0; i < 2; i++) {
        for (const c of dueItems(course, v.learning, now).slice(0, 3)) {
          v.learning = record(v.learning, c.id, "independent", now, {
            choices: v.learning.progress[c.id].stage === "bloom" ? 4 : 3,
          });
        }
      }
      v = unlockBooks(v, now);
      if ([29, 89, 364].includes(d))
        reached.push(Object.keys(v.learning.progress).length);
    }
    expect(reached[0]).toBeGreaterThanOrEqual(30);
    expect(reached[1]).toBeGreaterThanOrEqual(90);
    expect(reached[2]).toBe(300);
    expect(Object.keys(v.books)).toHaveLength(books.length);
  });
});

it("跨午夜调慢系统时钟后单字记录仍可恢复", () => {
  const s = storage.createSnapshot();
  s.learning = record(s.learning, "ri", "independent", noon);
  s.learning = record(s.learning, "ri", "exposure", noon - 10000);
  expect(storage.parseBackup(JSON.stringify(s))).toEqual(s);
});

it("只有真实答题可以领取识字、主题与章节奖励，同一主题升阶保留首次日期", () => {
  const snap = storage.createSnapshot();
  const ids = course.map((c) => c.id);
  let state = markKnown(snap.learning, ids, true);
  expect(state.badges).toEqual({});
  state = markKnown(state, ids, false);
  for (const id of ids.slice(0, 10))
    state = record(state, id, "assisted", noon);
  expect(state.badges["words-10"]?.earnedAt).toBe(noon);
  for (const id of ids.slice(10))
    state = record(state, id, "independent", noon + 1);
  expect(state.badges["chapter-4"]).toBeDefined();
  expect(state.badges["theme-park"]).toMatchObject({
    tier: 3,
    earnedAt: noon + 1,
  });
  expect(state.badges["words-300"]).toBeDefined();
  expect(Object.keys(state.badges)).toHaveLength(17);
  snap.learning = state;
  expect(storage.parseBackup(JSON.stringify(snap))).toEqual(snap);
});

it("主题章在四分之一、六成和全收集时升阶，重玩不改首获与升级日期", () => {
  const snap = storage.createSnapshot();
  const group = course.filter((c) => c.theme === "numbers");
  for (const [index, c] of group.entries()) {
    snap.learning = record(snap.learning, c.id, "assisted", 100 + index);
    const ratio = (index + 1) / group.length;
    expect(snap.learning.badges["theme-numbers"]?.tier).toBe(
      ratio === 1 ? 3 : ratio >= 0.6 ? 2 : ratio >= 0.25 ? 1 : undefined,
    );
  }
  const earned = snap.learning.badges["theme-numbers"]!;
  expect(earned.earnedAt).toBe(99 + Math.ceil(group.length / 4));
  expect(earned.upgradedAt).toBe(99 + group.length);
  expect(
    record(snap.learning, group[0].id, "independent", 500).badges[
      "theme-numbers"
    ],
  ).toEqual(earned);
});

it("备份拒绝伪造的活动记录、未知印章和超出范围的等级", () => {
  const v = storage.createSnapshot();
  v.learning = record(v.learning, "ri", "exposure", 1);
  const clone = () => structuredClone(v);
  for (const change of [
    (s: typeof v) => {
      s.stamps["book-unknown"] = 1;
    },
    (s: typeof v) => {
      s.learning.badges["theme-park"] = { earnedAt: 1, tier: 4 as 1 };
    },
    (s: typeof v) => {
      s.learning.progress.ri.history[0].outcome = "independent";
    },
    (s: typeof v) => {
      s.learning.progress.ri.stage = "bloom";
    },
    (s: typeof v) => {
      s.learning.progress.ri.buildCount = 1;
    },
    (s: typeof v) => {
      s.learning.progress.ri.history[0].at = 0;
    },
  ]) {
    const bad = clone();
    change(bad);
    expect(storage.parseBackup(JSON.stringify(bad))).toBeNull();
  }
});
