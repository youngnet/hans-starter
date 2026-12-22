import { describe, expect, it } from "vitest";
import { characters } from "../data/content";

import { createSnapshot, parseBackup } from "./storage";
import { record, markKnown, dailyJourney, dueItems } from "./scheduler";
import { quizOptions } from "./questions";
import { planSession } from "./session";
import { course, byId } from "./curriculum";

const day = 86_400_000;
const blank = createSnapshot;
const items = characters.slice(0, 3);
describe("家长备份", () => {
  it.each([
    { stage: "star" },
    { intervalDays: 3 },
    { independentCount: -1 },
    { assistedCount: 100 },
    { completedAt: 20 },
    { history: {} },
    { strokeCompleted: 3 },
    { lastSeenAt: null },
  ])("拒绝无效字进度 %j", (invalid) => {
    const saved = blank();
    saved.learning = record(saved.learning, "ri", "exposure", 0);
    Object.assign(saved.learning.progress.ri, invalid);
    expect(parseBackup(JSON.stringify(saved))).toBeNull();
  });
  it.each([
    { enableStroke: 1 },
    { quizChoices: 5 },
    { dailyNewLimit: 0 },
    { enableSfx: "yes" },
    { sessionMinutes: 1 },
  ])("拒绝无效选项 %j", (invalid) => {
    const saved = blank();
    expect(
      parseBackup(
        JSON.stringify({
          ...saved,
          settings: { ...saved.settings, ...invalid },
        }),
      ),
    ).toBeNull();
  });
  it.each([
    { ri: { ri: 1 } },
    { ri: { shan: -1 } },
    { ri: { shan: 1.5 } },
    { foo: { shan: 1 } },
    { ["__proto__"]: { shan: 2 } },
  ])("拒绝损坏的易混对 %j", (confusions) => {
    const saved = blank();
    expect(
      parseBackup(
        JSON.stringify({
          ...saved,
          learning: { ...saved.learning, confusions },
        }),
      ),
    ).toBeNull();
  });
  it("不以空白进度代替损坏或不支持的备份", () => {
    for (const raw of [
      "null",
      "{",
      "{}",
      "[]",
      JSON.stringify({ ...blank(), version: 2 }),
      JSON.stringify({ ...blank(), books: { book: { readCount: -1 } } }),
    ])
      expect(parseBackup(raw)).toBeNull();
  });
});
describe("复习和课程", () => {
  it("分级不丢字，易混字均可用，部件可以组成不泄题的拼字选项", () => {
    expect(new Set(course.map((c) => c.id)).size).toBe(300);
    expect(new Set(course.map((c) => c.level))).toEqual(new Set([1, 2, 3, 4]));
    expect(course.filter((c) => c.radicals).length).toBeGreaterThanOrEqual(80);
    for (const c of course) {
      expect(["pictograph", "compound", "abstract", "ideograph"]).toContain(
        c.category,
      );
      expect(c.confusables.length).toBeGreaterThan(0);
      expect(new Set(c.confusables).size).toBe(c.confusables.length);
      for (const id of c.confusables)
        expect(byId.has(id) && id !== c.id).toBe(true);
      if (c.radicals) {
        expect(c.radicals.parts).toHaveLength(2);
        expect(c.radicals.parts).not.toContain(c.radicals.distractor);
        expect(c.radicals.hint.trim()).toBeTruthy();
      }
    }
    expect(byId.get("hua")?.radicals?.parts).toEqual(["艹", "化"]);
  });
  it("跨天按六挡延长，低难度不直接开花", () => {
    let state = blank().learning;
    for (const [i, interval] of [1, 2, 4, 7, 15, 30, 30].entries()) {
      state = record(state, "ri", "independent", i * day, { choices: 2 });
      expect(state.progress.ri).toMatchObject({
        intervalDays: interval,
        dueAt: (i + interval) * day,
        stage: i === 0 ? "sprout" : "bud",
      });
    }
  });
  it.each([{ choices: 4 }, { sentence: true }])(
    "跨天独立完成进阶题 %j 可开花，当天重复不升级",
    (extra) => {
      let state = record(blank().learning, "ri", "independent", 0);
      state = record(state, "ri", "independent", day);
      state = record(state, "ri", "independent", day + 1, extra);
      expect(state.progress.ri).toMatchObject({ stage: "bud", dueAt: 3 * day });
      state = record(state, "ri", "independent", 3 * day, extra);
      expect(state.progress.ri.stage).toBe("bloom");
    },
  );
  it("答错仅降一档并马上复习，重试不抹掉当天复习，累计真实错选", () => {
    let state = blank().learning;
    for (let i = 0; i < 4; i++)
      state = record(state, "ri", "independent", day * i, { choices: 4 });
    state = record(state, "ri", "incorrect", 4 * day, { chosenId: "shan" });
    state = record(state, "ri", "assisted", 4 * day + 1);
    expect(state.progress.ri).toMatchObject({
      stage: "bud",
      intervalDays: 4,
      dueAt: 4 * day,
    });
    expect(dueItems(items, state, 4 * day + 1)[0].id).toBe("ri");
    expect(state.confusions.ri.shan).toBe(1);
    expect(
      parseBackup(JSON.stringify({ ...blank(), learning: state })),
    ).toBeTruthy();
  });
  it("家长批量跳过和撤销不伪造答题记录", () => {
    const start = record(blank().learning, "ri", "assisted", 0);
    const state = markKnown(start, ["ri", "shan"], true);
    expect(state.progress.ri.stage).toBe("sprout");
    expect(state.progress.shan).toBeUndefined();
    expect(dueItems(items, state, 2 * day)).toHaveLength(0);
    expect(dailyJourney(items, state, 3, day).map((c) => c.id)).toEqual([
      "yue",
    ]);
    expect(markKnown(state, ["ri", "shan"], false)).toEqual(start);
  });
  it("每日新增上限累计到当地次日，手动跳过不占名额", () => {
    const now = new Date(2026, 11, 17, 12).getTime();
    let state = markKnown(blank().learning, ["shan"], true);
    state = record(state, "ri", "exposure", now);
    expect(dailyJourney(items, state, 1, now + 5).map((c) => c.id)).toEqual([
      "ri",
    ]);
    expect(dailyJourney(items, state, 1, now + day).map((c) => c.id)).toEqual([
      "ri",
      "yue",
    ]);
  });
  it("到期字多时为新字留一个位置，同轮不重复", () => {
    let state = blank().learning;
    for (const c of items) state = record(state, c.id, "exposure", 0);
    expect(
      dailyJourney([...items, ...characters], state, 3, day).map((c) => c.id),
    ).toEqual(["ri", "yue", "shui"]);
  });
  it.each([
    ["seed", 2],
    ["sprout", 2],
    ["bud", 3],
    ["bloom", 4],
  ] as const)("为 %s 安排 %i 个不同选项且仅有一个答案", (stage, n) => {
    const target = characters[0];
    const options = quizOptions(target, stage, "auto");
    expect(new Set(options.map((c) => c.id)).size).toBe(n);
    expect(options).toContain(target);
    if (n > 2)
      expect(options.some((c) => target.confusables.includes(c.id))).toBe(true);
  });
  it("每字即学即练，混合复现不遗漏，新字不填空", () => {
    const steps = planSession(items, "steady");
    expect(steps.map((s) => s.kind)).toEqual([
      "intro",
      "stroke",
      "intro",
      "stroke",
      "intro",
      "stroke",
      "quiz",
      "quiz",
      "quiz",
    ]);
    expect(steps.slice(0, 6).map((s) => s.item.id)).toEqual(
      items.flatMap((c) => [c.id, c.id]),
    );
    expect(new Set(steps.slice(6).map((s) => s.item))).toEqual(new Set(items));
  });
  it("启蒙两字轮仍可拼装和点亮，听音在本轮字中选择", () => {
    const pair = [byId.get("hua")!, items[0]];
    expect(planSession(pair, "gentle").map((s) => s.kind)).toEqual([
      "intro",
      "build",
      "intro",
      "stroke",
      "quiz",
      "quiz",
    ]);
    expect(new Set(quizOptions(items[0], "sprout", 2, pair))).toEqual(
      new Set(pair),
    );
  });
});

it("自动三选一后同轮独立填空可以开花，间隔只增长一次", () => {
  let state = blank().learning;
  for (const i of [0, 1, 3]) {
    state = record(state, "ri", "independent", i * day, {
      choices: i === 3 ? 3 : 2,
    });
    state = record(state, "ri", "independent", i * day + 500, {
      sentence: true,
    });
    expect(state.progress.ri.stage).toBe(
      i === 0 ? "sprout" : i === 1 ? "bud" : "bloom",
    );
  }
  expect(state.progress.ri.dueAt).toBe(7 * day);
  expect(
    parseBackup(JSON.stringify({ ...blank(), learning: state })),
  ).toBeTruthy();
});

it("辅助填空不会抹去跨天辨认的独立记录", () => {
  let state = record(blank().learning, "ri", "independent", 0, { choices: 2 });
  state = record(state, "ri", "assisted", 500, { sentence: true });
  state = record(state, "ri", "independent", day, { choices: 2 });
  expect(state.progress.ri.stage).toBe("bud");
  expect(
    parseBackup(JSON.stringify({ ...blank(), learning: state })),
  ).toBeTruthy();
});

it("辨认失误后同一轮填空答对仍保留当日复习", () => {
  let state = record(blank().learning, "ri", "incorrect", 10, {
    chosenId: "shan",
  });
  state = record(state, "ri", "assisted", 100);
  state = record(state, "ri", "independent", 400, {
    sentence: true,
    keepDue: true,
  });
  expect(state.progress.ri.dueAt).toBe(10);
  expect(state.progress.ri.independentCount).toBe(1);
  expect(
    parseBackup(JSON.stringify({ ...blank(), learning: state })),
  ).toBeTruthy();
});
