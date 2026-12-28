import { expect, it } from "vitest";
import { byId } from "./curriculum";
import { restoreDaily, type RoundEvent } from "./daily";
import { dayKey, record } from "./scheduler";
import { planDailyRound } from "./session";
import { snapshotReducer } from "./snapshotReducer";
import { createSnapshot, parseBackup, type AppSnapshot } from "./storage";

const now = Date.now();
const day = dayKey(now);
const letters = (...ids: string[]) => ids.map((id) => byId.get(id)!);
function start(s = createSnapshot(), ids = ["ri", "shui"], id = "first") {
  const round = planDailyRound(id, letters(...ids), s.settings, s.learning);
  return snapshotReducer(s, {
    type: "startDaily",
    at: now,
    task: { profile: "default", day, done: s.daily?.done, round },
  });
}
function apply(s: AppSnapshot, event: RoundEvent) {
  const { id, index } = s.daily!.round!;
  return snapshotReducer(s, { type: "daily", id, index, event, at: now });
}
const next = (s: AppSnapshot) => apply(s, { type: "next" });
const answer = (s: AppSnapshot) =>
  apply(s, { type: "next", result: "independent" });
const reload = (s: unknown) => parseBackup(JSON.stringify(s))!;

it("首页整轮冻结题序、选项、点读和落笔位置，小游戏结算不抢任务", () => {
  let s = start();
  const steps = s.daily!.round!.steps;
  expect(steps.map((s) => s.kind + "-" + s.id)).toEqual([
    "intro-ri",
    "stroke-ri",
    "intro-shui",
    "stroke-shui",
    "quiz-ri",
    "quiz-shui",
  ]);
  s = reload(apply(s, { type: "explore" }));
  expect(s.daily?.round?.progress.explored).toBe(true);
  s = next(s);
  s = reload(apply(s, { type: "pen", strokes: 3, light: true }));
  expect(s.daily?.round?.progress).toEqual({ strokes: 3, light: true });
  s = snapshotReducer(s, { type: "finish", ids: ["shan"], at: now });
  expect(s.daily?.done).toBeUndefined();
  s = next(next(next(s)));
  expect(s.daily?.round?.index).toBe(4);
  s = reload(apply(s, { type: "wrong", choice: "shui" }));
  expect(s.daily?.round?.steps).toEqual(steps);
  expect(s.daily?.round?.progress.wrong).toEqual(["shui"]);
  expect(apply(s, { type: "wrong", choice: "shui" })).toBe(s);
  s = reload(answer(s));
  expect(s.learning.progress.ri).toMatchObject({
    incorrectCount: 1,
    assistedCount: 1,
    independentCount: 0,
    dueAt: now,
  });
  expect(s.learning.progress.ri.history.at(-1)?.assistance).toBe("retry");
  expect(s.learning.confusions.ri.shui).toBe(1);
  expect(s.daily?.round?.index).toBe(5);
  const duplicate = {
    type: "daily",
    at: now,
    id: "first",
    index: 4,
    event: { type: "next", result: "independent" },
  } as const;
  expect(snapshotReducer(s, duplicate)).toBe(s);
  s = reload(answer(s));
  expect(s.learning.progress.shui.independentCount).toBe(1);
  expect(s.learning.sessions).toBe(2);
  expect(s.daily?.done).toEqual(["ri", "shui"]);
  expect(s.daily?.round).toBeUndefined();
  expect(snapshotReducer(s, { ...duplicate, index: 5 })).toBe(s);
  s = start(s, ["shan"], "second");
  expect(snapshotReducer(s, { ...duplicate, index: 0 })).toBe(s);
  s = reload(answer(next(next(s))));
  expect(s.learning.sessions).toBe(3);
  expect(s.daily?.done).toEqual(["ri", "shui"]);
  expect(s.learning.badges.learn?.earnedAt).toBe(now);
});

it("示范不替答，退回重进后保留辅助，切换点亮不授予描红", () => {
  const initial = createSnapshot();
  initial.settings.enableStroke = true;
  let s = next(start(initial, ["ri"]));
  s = reload(apply(s, { type: "pen", strokes: 2, light: true }));
  s = apply(s, { type: "next", traced: true });
  expect(s.learning.progress.ri.strokeCompleted).toBe(false);
  expect(s.learning.badges.writer).toBeUndefined();
  s = reload(apply(s, { type: "hint", example: true }));
  expect(s.daily!.round!.progress).toMatchObject({
    helped: true,
    example: true,
  });
  expect(s.learning.progress.ri.completedAt).toBeUndefined();
  expect(next(s)).toBe(s);
  expect(answer(s).learning.progress.ri.lastResult).toBe("assisted");
  expect(answer(s).learning.progress.ri.history.at(-1)?.assistance).toBe(
    "sample",
  );
});

it("拼字、额外描红、听音和熟字填句分别续玩，完成拼字不重复发章", () => {
  const initial = createSnapshot();
  initial.settings.enableStroke = true;
  initial.settings.pace = "steady";
  initial.learning = record(
    record(initial.learning, "hua", "independent", now - 2 * 86400000),
    "hua",
    "independent",
    now - 86400000,
  );
  let s = start(initial, ["hua"]);
  expect(s.daily!.round!.steps.map((s) => s.kind)).toEqual([
    "build",
    "quiz",
    "fill",
  ]);
  s = reload(apply(s, { type: "built" }));
  expect(apply(s, { type: "built" })).toBe(s);
  expect(s.learning.progress.hua.buildCount).toBe(1);
  s = reload(apply(s, { type: "trace" }));
  expect(s.daily?.round?.progress.extraTrace).toBe(true);
  s = reload(apply(s, { type: "next", traced: true }));
  expect(s.learning.progress.hua.strokeCompleted).toBe(true);
  s = reload(answer(s));
  expect(s.daily?.round?.index).toBe(2);
  s = reload(answer(s));
  expect(s.learning.sessions).toBe(1);
  expect(s.learning.progress.hua.stage).toBe("bloom");
});

it("过日、换档、设置变化、损坏进度只丢弃无效计划；静音仍保留计划", () => {
  const s = next(start());
  expect(restoreDaily(s.daily, s, "kid-other")).toBeUndefined();
  expect(restoreDaily(s.daily, s, "default", "2000-01-01")).toBeUndefined();
  for (const bad of [
    { steps: [null] },
    { index: 6 },
    { ids: ["bogus"] },
    { progress: { strokes: -1 } },
    { progress: { strokes: 4 } },
    { progress: { strokes: 1.5 } },
    { progress: { extraTrace: true } },
    {
      steps: s.daily!.round!.steps.map((step) =>
        step.kind === "quiz" ? { ...step, choices: ["ri", "ri"] } : step,
      ),
    },
  ]) {
    const result = reload({
      ...s,
      daily: { ...s.daily!, round: { ...s.daily!.round!, ...bad } },
    });
    expect(result.daily).toBeUndefined();
    expect(result.learning).toEqual(s.learning);
  }
  const change = (patch: Partial<AppSnapshot["settings"]>) =>
    snapshotReducer(s, {
      type: "replace",
      at: now,
      snapshot: { ...s, settings: { ...s.settings, ...patch } },
    });
  expect(change({ pace: "steady" }).daily).toBeUndefined();
  expect(change({ enableStroke: true }).daily).toBeUndefined();
  expect(change({ sound: false }).daily).toEqual(s.daily);
  expect(reload(createSnapshot()).daily).toBeUndefined();
});

it("损坏拼字选项或错项不影响当天已完成的首轮，也不覆盖旧成绩", () => {
  const done = answer(next(next(start(createSnapshot(), ["ri"]))));
  const s = next(start(done, ["hua"], "extra"));
  const round = s.daily!.round!;
  expect(reload(s).daily?.round).toEqual(round);
  for (const choices of [
    ["河", "江"],
    ["艹", "日"],
    ["化", "月"],
  ]) {
    const steps = round.steps.map((step) =>
      step.kind === "build" ? { ...step, choices } : step,
    );
    const { daily, learning } = reload({
      ...s,
      daily: { ...s.daily, round: { ...round, steps } },
    });
    expect(daily?.round).toBeUndefined();
    expect(daily?.done).toEqual(["ri"]);
    expect(learning).toEqual(s.learning);
  }
  const bad = { ...round, progress: { wrong: ["化"] } };
  expect(
    reload({ ...s, daily: { ...s.daily, round: bad } }).daily?.round,
  ).toBeUndefined();
});

it("连续两次操作成功才略过同种玩法，遇到困难恢复讲解", () => {
  const practice = (s: AppSnapshot, success: boolean) =>
    snapshotReducer(s, { type: "guide", guide: "light", at: now, success });
  const once = reload(practice(createSnapshot(), true));
  expect(once.settings.heardGuides).toEqual([]);
  const twice = reload(practice(once, true));
  expect(twice.settings.heardGuides).toEqual(["light"]);
  expect(practice(twice, false).settings.heardGuides).toEqual([]);
});

it.each(["picture", "sample", "muted", "unavailable"] as const)(
  "辅助来源 %s 随答题保存，不被重听或后续示范冲掉",
  (reason) => {
    let s = next(next(start(createSnapshot(), ["ri"])));
    s = reload(
      apply(s, { type: "hint", example: reason !== "picture", reason }),
    );
    expect(s.daily?.round?.progress.assistance).toBe(reason);
    s = reload(apply(s, { type: "hint", example: true }));
    expect(s.learning.progress.ri.completedAt).toBeUndefined();
    const answered = reload(answer(s));
    expect(answered.learning.progress.ri.history.at(-1)).toMatchObject({
      outcome: "assisted",
      assistance: reason,
    });
    expect(answered.learning.progress.ri.independentCount).toBe(0);
  },
);

it("不接收缺失辅助标记的样字和伪造来源，保留有效的长期记录", () => {
  const s = next(next(start(createSnapshot(), ["ri"])));
  const current = s.daily!.round!;
  for (const progress of [
    { example: true },
    { wrong: [current.steps[2].choices!.find((id) => id !== "ri")] },
    { helped: true, assistance: "unknown" },
    { assistance: "picture" },
  ]) {
    const restored = reload({
      ...s,
      daily: { ...s.daily, round: { ...current, progress } },
    });
    expect(restored.daily).toBeUndefined();
    expect(restored.learning).toEqual(s.learning);
  }
});

it("全字库的点亮和拼字步骤、两种学习节奏都可以恢复", () => {
  expect(byId.size).toBe(300);
  const snapshot = createSnapshot();
  for (const pace of ["gentle", "steady"] as const) {
    snapshot.settings.pace = pace;
    for (const item of byId.values()) {
      const s = next(start(snapshot, [item.id]));
      const round = s.daily!.round!;
      expect(restoreDaily(s.daily, s, "default")?.round, item.char).toEqual(
        round,
      );
      if (item.radicals) {
        const correct = item.radicals.parts[1];
        expect(apply(s, { type: "wrong", choice: correct }), item.char).toBe(s);
      }
    }
  }
});
