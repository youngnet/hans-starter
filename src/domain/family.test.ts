import { expect, it } from "vitest";
import { createSnapshot, parseBackup } from "./storage";
import { dayKey, finishSession, record, recordSeconds } from "./scheduler";
import { weeklyReport } from "./report";
import { snapshotReducer } from "./snapshotReducer";
const noon = new Date(2026, 11, 1, 12).getTime();
it("未结算也保留前台秒数，同日结算不覆盖，跨日分别统计", () => {
  const s = createSnapshot();
  s.learning = recordSeconds(s.learning, 12, noon);
  expect(parseBackup(JSON.stringify(s))?.learning.days["2026-12-01"]).toEqual({
    seconds: 12,
    sessions: 0,
    ids: [],
  });
  s.learning = finishSession(s.learning, ["ri"], noon);
  expect(s.learning.days[dayKey(noon)]).toEqual({
    seconds: 12,
    sessions: 1,
    ids: ["ri"],
  });
  s.learning = snapshotReducer(s, {
    type: "seconds",
    seconds: 5,
    at: noon + 86400000,
  }).learning;
  expect(s.learning.days["2026-12-02"].seconds).toBe(5);
  s.learning.days["2026-12-02"].seconds = -1;
  expect(parseBackup(JSON.stringify(s))).toBeNull();
});
it("旧 v3 采用每日十五分钟，拒绝伪造时长、开关和引导记录", () => {
  const s = createSnapshot();
  const saved = (extra: object) =>
    parseBackup(
      JSON.stringify({ ...s, settings: { ...s.settings, ...extra } }),
    );
  expect(
    saved({ dailyLimitMinutes: undefined })?.settings.dailyLimitMinutes,
  ).toBe(15);
  for (const bad of [
    { dailyLimitMinutes: 0 },
    { limitBooks: 0 },
    { bedtime: "yes" },
    { heardGuides: ["oops"] },
    { pace: "fast" },
  ])
    expect(saved(bad)).toBeNull();
});

it("七天统计按当地日期，合并双向误选，仅计窗口内新芽", () => {
  let state = createSnapshot().learning;
  state = record(state, "shan", "incorrect", noon - 7 * 86400000, {
    chosenId: "ri",
  });
  state = record(state, "ri", "incorrect", noon - 6 * 86400000, {
    chosenId: "shui",
  });
  state = record(state, "shui", "incorrect", noon, { chosenId: "ri" });
  state = recordSeconds(state, 90, noon);
  state = recordSeconds(state, 99, noon - 7 * 86400000);
  const week = weeklyReport(state, noon);
  expect(week.seconds).toBe(90);
  expect(week.sprouts).toBe(2);
  expect(week.pairs).toHaveLength(1);
  expect(week.pairs[0].count).toBe(2);
});

it("练过的开花字包括本周在帮助下完成的复习，排除未来记录", () => {
  let state = createSnapshot().learning;
  for (const daysAgo of [10, 9, 8]) {
    state = record(state, "ri", "independent", noon - daysAgo * 86400000, {
      choices: 4,
    });
  }
  expect(state.progress.ri.stage).toBe("bloom");
  expect(weeklyReport(state, noon).blooms).toBe(0);
  state = record(state, "ri", "assisted", noon);
  expect(weeklyReport(state, noon).blooms).toBe(1);
  expect(weeklyReport(state, noon - 1).blooms).toBe(0);
});
