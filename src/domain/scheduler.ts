import { shuffled } from "./shuffle";
import type {
  BadgeId,
  CharacterData,
  CharacterProgress,
  LearningState,
  LearningOutcome,
  MasteryStage,
  AppSettings,
} from "../types";
import { byId, course } from "./curriculum";

const DAY = 86_400_000;
export const intervals = [1, 2, 4, 7, 15, 30, 60, 90, 180];
export const stages: MasteryStage[] = ["seed", "sprout", "bud", "bloom"];
export type Evidence = {
  chosenId?: string;
  choices?: number;
  sentence?: boolean;
  keepDue?: boolean;
};

export function dayKey(now: number) {
  const d = new Date(now);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function finishSession(
  state: LearningState,
  ids: string[],
  now = Date.now(),
): LearningState {
  const key = dayKey(now);
  const today = state.days[key] ?? { sessions: 0, ids: [] };
  const days = {
    ...state.days,
    [key]: {
      sessions: today.sessions + 1,
      ids: [...new Set([...today.ids, ...ids.filter((id) => byId.has(id))])],
    },
  };
  const dated = Object.keys(days);
  if (dated.length > 366) delete days[dated.sort()[0]];
  return { ...state, days, sessions: state.sessions + 1 };
}
export function recordBadge(
  state: LearningState,
  id: BadgeId,
  now = Date.now(),
): LearningState {
  if (state.badges[id]) return state;
  return { ...state, badges: { ...state.badges, [id]: { earnedAt: now } } };
}
// 家长标记只影响课程推荐。以下奖励全部以真实完成过的字计数。
function awardProgress(state: LearningState, item: CharacterData, now: number) {
  const badges = { ...state.badges };
  const done = (c: CharacterData) =>
    state.progress[c.id]?.completedAt !== undefined;
  const grant = (key: BadgeId, tier?: 1 | 2 | 3) => {
    const prev = badges[key];
    if (prev && (!tier || tier <= (prev.tier ?? 1))) return;
    badges[key] = {
      earnedAt: prev?.earnedAt ?? now,
      featuredId: item.id,
      ...(tier ? { tier } : {}),
      ...(prev ? { upgradedAt: now } : {}),
    };
  };
  const count = course.filter(done).length;
  if (count === 10 || count === 100 || count === 300) grant(`words-${count}`);
  if (course.every((c) => c.level !== item.level || done(c)))
    grant(`chapter-${item.level}`);
  const group = course.filter((c) => c.theme === item.theme);
  const ratio = group.filter(done).length / group.length;
  if (ratio >= 0.25)
    grant(`theme-${item.theme}`, ratio === 1 ? 3 : ratio >= 0.6 ? 2 : 1);
  return { ...state, badges };
}
export function markKnown(
  state: LearningState,
  ids: string[],
  known: boolean,
): LearningState {
  const selected = new Set(state.parentKnown);
  for (const id of ids)
    if (byId.has(id)) {
      if (known) selected.add(id);
      else selected.delete(id);
    }
  return { ...state, parentKnown: [...selected] };
}
function seed(now: number): CharacterProgress {
  return {
    stage: "seed",
    firstSeenAt: now,
    lastSeenAt: now,
    dueAt: now + DAY,
    intervalDays: 1,
    independentCount: 0,
    assistedCount: 0,
    incorrectCount: 0,
    spacedStreak: 0,
    strokeCompleted: false,
    buildCount: 0,
    history: [],
  };
}
export function recordStrokeComplete(
  state: LearningState,
  id: string,
  now = Date.now(),
) {
  return record(state, id, "stroke", now);
}
export function record(
  state: LearningState,
  id: string,
  result: LearningOutcome | "stroke" | "build",
  now = Date.now(),
  evidence: Evidence = {},
): LearningState {
  if (!byId.has(id) || (result === "build" && !byId.get(id)?.radicals))
    return state;
  const prev = state.progress[id] ?? seed(now);
  now = Math.max(now, prev.lastSeenAt);
  const chosen =
    result === "incorrect" &&
    evidence.chosenId &&
    evidence.chosenId !== id &&
    byId.has(evidence.chosenId)
      ? evidence.chosenId
      : undefined;
  const item: CharacterProgress = {
    ...prev,
    lastSeenAt: now,
    history: [
      ...prev.history.slice(-11),
      { at: now, outcome: result, ...(chosen ? { chosenId: chosen } : {}) },
    ],
  };
  if (result === "stroke") item.strokeCompleted = true;
  if (result === "build") item.buildCount++;
  if (item.stage === "seed" && result !== "stroke") item.stage = "sprout";
  let confusions = state.confusions;
  if (result !== "exposure" && result !== "stroke" && result !== "build") {
    item.lastAttemptAt = now;
    item.lastResult = result;
    const index = intervals.indexOf(prev.intervalDays);
    if (result === "incorrect") {
      item.incorrectCount++;
      item.spacedStreak = 0;
      item.stage = stages[Math.max(1, stages.indexOf(item.stage) - 1)];
      if (item.stage === "bud") item.budSince = now;
      else delete item.budSince;
      item.intervalDays = Math.min(7, intervals[Math.max(0, index - 1)]);
      item.dueAt = now;
      if (chosen) {
        const row = confusions[id] ?? {};
        confusions = {
          ...confusions,
          [id]: { ...row, [chosen]: (row[chosen] ?? 0) + 1 },
        };
      }
    } else {
      item.completedAt ??= now;
      if (result === "assisted") {
        item.assistedCount++;
        if (
          !evidence.keepDue &&
          (prev.lastAttemptAt === undefined || now - prev.lastAttemptAt >= DAY)
        )
          item.dueAt = now + DAY;
      } else {
        item.independentCount++;
        const spaced =
          prev.lastIndependentAt === undefined ||
          now - prev.lastIndependentAt >= DAY;
        if (!evidence.keepDue) {
          if (spaced) {
            item.lastIndependentAt = now;
            item.spacedStreak++;
          }
          if (
            item.stage === "bud" &&
            (evidence.choices === 4 || evidence.sentence) &&
            now - item.budSince! >= DAY
          ) {
            item.stage = "bloom";
            delete item.budSince;
          } else if (item.stage === "sprout" && item.spacedStreak >= 2) {
            item.stage = "bud";
            item.budSince = now;
          }
          if (spaced) {
            const max = item.stage === "bloom" ? 180 : 30;
            item.intervalDays = Math.min(
              max,
              intervals[
                Math.min(
                  intervals.length - 1,
                  index + Number(prev.spacedStreak > 0),
                )
              ],
            );
            item.dueAt = now + item.intervalDays * DAY;
          }
        }
      }
    }
  }
  const next = {
    ...state,
    progress: { ...state.progress, [id]: item },
    confusions,
  };
  if (result === "stroke") return recordBadge(next, "writer", now);
  if (result === "build") return recordBadge(next, "builder", now);
  return prev.completedAt === undefined && item.completedAt !== undefined
    ? awardProgress(next, byId.get(id)!, now)
    : next;
}
export function dueItems(
  items: CharacterData[],
  state: LearningState,
  now = Date.now(),
) {
  const known = new Set(state.parentKnown);
  // 当日新错题优先，随后按最久未复习排序，避免固定几个字反复占位。
  const priority = (c: CharacterData) => {
    const p = state.progress[c.id];
    return Number(p.lastResult === "incorrect" && now - p.dueAt < DAY);
  };
  return items
    .filter((c) => !known.has(c.id) && state.progress[c.id]?.dueAt <= now)
    .sort(
      (a, b) =>
        priority(b) - priority(a) ||
        state.progress[a.id].dueAt - state.progress[b.id].dueAt,
    );
}
export function dailyJourney(
  items: CharacterData[],
  state: LearningState,
  limit: number,
  now = Date.now(),
) {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const used = Object.values(state.progress).filter(
    (p) => p.firstSeenAt >= start && p.firstSeenAt <= now,
  ).length;
  const known = new Set(state.parentKnown);
  const eligible = [...new Set(items)].filter((c) => !known.has(c.id));
  const due = dueItems(eligible, state, now);
  // 至少三轮待复习且已有逾期一天的字时，先巩固。连续两天没接触新字后恢复一席。
  const recent = new Date(start);
  recent.setDate(recent.getDate() - 2);
  const hasNew = eligible.some(
    (c) => state.progress[c.id]?.firstSeenAt >= recent.getTime(),
  );
  const consolidate =
    due.length >= 9 &&
    hasNew &&
    due.some((c) => now - state.progress[c.id].dueAt >= DAY);
  const fresh = consolidate
    ? []
    : eligible
        .filter((c) => !state.progress[c.id])
        .slice(0, Math.max(0, limit - used));
  const seen = eligible
    .filter((c) => state.progress[c.id])
    .sort(
      (a, b) =>
        state.progress[a.id].lastSeenAt - state.progress[b.id].lastSeenAt,
    );
  const unfinished = seen.filter(
    (c) => state.progress[c.id].completedAt === undefined,
  );
  const priority = [...new Set([...due, ...unfinished])];
  return [
    ...new Set([
      ...priority.slice(0, fresh.length ? 2 : 3),
      ...fresh,
      ...priority,
      ...seen,
    ]),
  ].slice(0, 3);
}

export function quizOptions(
  target: CharacterData,
  stage: MasteryStage,
  setting: AppSettings["quizChoices"],
) {
  const n =
    setting === "auto"
      ? stage === "bloom"
        ? 4
        : stage === "bud"
          ? 3
          : 2
      : setting;
  const similar =
    n > 2 ? shuffled(target.confusables.map((id) => byId.get(id)!)) : [];
  const pool = shuffled(
    course.filter((c) => c.theme === target.theme && c.id !== target.id),
  );
  const options = [target, ...new Set([...similar, ...pool])];
  return shuffled(options.slice(0, n));
}

// 手动选字不受首页推荐上限限制，也会记入当天接触过的字。
export function practiceItems(items: CharacterData[], state: LearningState) {
  const eligible = items.filter((c) => !state.parentKnown.includes(c.id));
  const due = dueItems(eligible, state);
  const unseen = eligible.filter((c) => !state.progress[c.id]);
  return [
    ...new Set([...due.slice(0, 2), ...unseen, ...due, ...eligible]),
  ].slice(0, 3);
}

// 家长报告保留每个方向的累计次数，找不同把两个方向合在一起。
export type TwinPair = { left: CharacterData; right: CharacterData };
export function nextTwins(state: LearningState): TwinPair | undefined {
  let best: TwinPair | undefined;
  let max = 1;
  const pending = (a: string, b: string) =>
    (state.confusions[a]?.[b] ?? 0) - (state.reviewedConfusions?.[a]?.[b] ?? 0);
  for (const [id, row] of Object.entries(state.confusions)) {
    for (const other of Object.keys(row)) {
      const count = pending(id, other) + pending(other, id);
      if (count > max) {
        best = { left: byId.get(id)!, right: byId.get(other)! };
        max = count;
      }
    }
  }
  return best;
}
export function reviewTwins(
  state: LearningState,
  pair: TwinPair,
): LearningState {
  const reviewedConfusions = { ...state.reviewedConfusions };
  const a = pair.left.id,
    b = pair.right.id;
  for (const [id, other] of [
    [a, b],
    [b, a],
  ]) {
    const n = state.confusions[id]?.[other];
    if (n) reviewedConfusions[id] = { ...reviewedConfusions[id], [other]: n };
  }
  return { ...state, reviewedConfusions };
}
