import type { TwinPair } from "./questions";
import type {
  Assistance,
  BadgeId,
  CharacterData,
  CharacterProgress,
  LearningState,
  LearningOutcome,
  MasteryStage,
} from "../types";
import { catalogById, course, type CatalogItem } from "./catalog";

const DAY = 86_400_000;
export const intervals = [1, 2, 4, 7, 15, 30, 60, 90, 180];
export const stages: MasteryStage[] = ["seed", "sprout", "bud", "bloom"];
export type Evidence = {
  assistance?: Assistance;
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
function updateDay(
  state: LearningState,
  key: string,
  day: LearningState["days"][string],
) {
  const days = { ...state.days, [key]: day };
  const dated = Object.keys(days);
  if (dated.length > 366) delete days[dated.sort()[0]];
  return { ...state, days };
}

export function recordSeconds(
  state: LearningState,
  seconds: number,
  at: number,
) {
  if (!Number.isSafeInteger(seconds) || seconds <= 0) return state;
  const key = dayKey(at);
  const today = state.days[key] ?? { sessions: 0, ids: [] };
  return updateDay(state, key, {
    ...today,
    seconds: Math.min(90000, (today.seconds ?? 0) + seconds),
  });
}

export function finishSession(
  state: LearningState,
  ids: string[],
  now = Date.now(),
): LearningState {
  const key = dayKey(now);
  const today = state.days[key] ?? { sessions: 0, ids: [] };
  return {
    ...updateDay(state, key, {
      ...today,
      sessions: today.sessions + 1,
      ids: [
        ...new Set([...today.ids, ...ids.filter((id) => catalogById.has(id))]),
      ],
    }),
    sessions: state.sessions + 1,
  };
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
function awardProgress(state: LearningState, item: CatalogItem, now: number) {
  const badges = { ...state.badges };
  const done = (c: CatalogItem) =>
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
    if (catalogById.has(id)) {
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
  if (
    !catalogById.has(id) ||
    (result === "build" && !catalogById.get(id)?.buildable)
  )
    return state;
  const prev = state.progress[id] ?? seed(now);
  now = Math.max(now, prev.lastSeenAt);
  const chosen =
    result === "incorrect" &&
    evidence.chosenId &&
    evidence.chosenId !== id &&
    catalogById.has(evidence.chosenId)
      ? evidence.chosenId
      : undefined;
  const item: CharacterProgress = {
    ...prev,
    lastSeenAt: now,
    history: [
      ...prev.history.slice(-11),
      {
        at: now,
        outcome: result,
        ...(chosen ? { chosenId: chosen } : {}),
        ...(result === "assisted" && evidence.assistance
          ? { assistance: evidence.assistance }
          : {}),
      },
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
    ? awardProgress(next, catalogById.get(id)!, now)
    : next;
}
export function dueItems<T extends { id: string }>(
  items: T[],
  state: LearningState,
  now = Date.now(),
) {
  const known = new Set(state.parentKnown);
  // 当日新错题优先，随后按最久未复习排序，避免固定几个字反复占位。
  const priority = (c: T) => {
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
export function dailyJourney<T extends { id: string }>(
  items: T[],
  state: LearningState,
  limit: number,
  now = Date.now(),
  size = 3,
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
      ...priority.slice(0, fresh.length ? size - 1 : size),
      ...fresh,
      ...priority,
      ...seen,
    ]),
  ].slice(0, size);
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
