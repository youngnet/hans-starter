import {
  assistanceReasons,
  type Assistance,
  type AnswerResult,
  type AppSettings,
  type LearningState,
} from "../types";
import { catalogById } from "./catalog";
import { builderOptions } from "../activities/RadicalBuilder/builderData";
import {
  dayKey,
  finishSession,
  record,
  recordBadge,
  reviewTwins,
} from "./scheduler";
import type { AppSnapshot } from "./storage";
import type { TwinPair } from "./questions";
import type { SessionStep } from "./session";

// 只保存题目与已落定的操作。音频凭据、手指轨迹和反馈动画都只属于当前页面。
export type PlannedStep = {
  kind: Exclude<SessionStep["kind"], "pair">;
  id: string;
  choices?: string[];
  practice?: number;
  short?: boolean;
};
export type StepProgress = {
  explored?: boolean;
  wrong?: string[];
  helped?: boolean;
  example?: boolean;
  assistance?: Assistance;
  strokes?: number;
  light?: boolean;
  assembled?: boolean;
  extraTrace?: boolean;
};
export type DailyRound = {
  id: string;
  origin: "home";
  config: string;
  ids: string[];
  steps: PlannedStep[];
  index: number;
  progress: StepProgress;
  twins?: string[];
  mistakes: string[];
  revisit: string[];
};
export type DailyTask = {
  day: string;
  profile: string;
  done?: string[];
  round?: DailyRound;
};
export type RoundEvent =
  | { type: "twins"; pair: TwinPair }
  | { type: "explore" }
  | { type: "hint"; example: boolean; reason?: Assistance }
  | { type: "wrong"; choice: string }
  | { type: "built" }
  | { type: "trace" }
  | { type: "pen"; strokes: number; light: boolean }
  | {
      type: "next";
      result?: Exclude<AnswerResult, "incorrect">;
      traced?: boolean;
    };

export function roundConfig(s: AppSettings) {
  // 编排或字库结构变更时递增版本。声音、拼音、时长等随时可改。
  return [1, s.pace, s.dailyNewLimit, s.quizChoices, s.enableStroke].join("/");
}

function validIds(value: unknown, max = 3): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= max &&
    new Set(value).size === value.length &&
    value.every((id) => catalogById.has(id))
  );
}

function validPlan(
  round: DailyRound,
  settings: AppSettings,
  learning: LearningState,
) {
  const { ids, config, steps, index, progress, twins, mistakes, revisit } =
    round;
  const gentle = settings.pace === "gentle";
  if (
    typeof round.id !== "string" ||
    !round.id ||
    round.id.length > 100 ||
    round.origin !== "home" ||
    config !== roundConfig(settings) ||
    !validIds(ids, gentle ? 2 : 3) ||
    !ids.length ||
    ids.some((id) => learning.parentKnown.includes(id)) ||
    !Array.isArray(steps) ||
    steps.length > 10 ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= steps.length ||
    !validIds(mistakes) ||
    !validIds(revisit) ||
    [...mistakes, ...revisit].some((id) => !ids.includes(id)) ||
    (twins !== undefined &&
      (index !== 0 || !validIds(twins, 2) || twins.length !== 2))
  )
    return false;
  // 只接受与课程相符的看字、动手、每字一题、可选填句顺序。
  let cursor = 0;
  let currentTarget = steps[index]?.id;
  for (const id of ids) {
    if (steps[cursor]?.kind === "intro") {
      const intro = steps[cursor++];
      if (intro.id !== id || typeof intro.short !== "boolean") return false;
    }
    const action = steps[cursor++];
    if (
      action?.id !== id ||
      action.kind !== (catalogById.get(id)!.buildable ? "build" : "stroke")
    )
      return false;
    if (action.kind === "build") {
      if (
        action.practice === undefined ||
        !Number.isSafeInteger(action.practice) ||
        action.practice < 0
      )
        return false;
      const expected = builderOptions(
        catalogById.get(id)!,
        action.practice,
        gentle,
      );
      const choices = action.choices;
      if (
        !Array.isArray(choices) ||
        choices.length !== expected.choices.length ||
        !expected.choices.every((part) => choices.includes(part))
      )
        return false;
      if (action === steps[index]) currentTarget = expected.target;
    }
  }
  const pending = new Set(ids);
  for (; cursor < steps.length; cursor++) {
    const s = steps[cursor];
    if (s.kind === "quiz") {
      if (!pending.delete(s.id)) return false;
    } else if (
      s.kind !== "fill" ||
      gentle ||
      !ids.includes(s.id) ||
      pending.size ||
      cursor !== steps.length - 1
    )
      return false;
    if (
      !validIds(s.choices, 4) ||
      !s.choices.includes(s.id) ||
      s.choices.length < 2 ||
      (gentle && s.choices.length !== 2) ||
      (s.kind === "quiz" &&
        !gentle &&
        settings.quizChoices !== "auto" &&
        s.choices.length !== settings.quizChoices) ||
      (s.kind === "fill" && s.choices.length !== 3)
    )
      return false;
    if (cursor < index && learning.progress[s.id]?.completedAt === undefined)
      return false;
  }
  const step = steps[index];
  if (
    pending.size ||
    !progress ||
    typeof progress !== "object" ||
    Array.isArray(progress)
  )
    return false;
  const { wrong, strokes } = progress;
  const pen = step.kind === "stroke" || progress.extraTrace;
  if (
    (progress.example || (step.kind !== "build" && wrong?.length)) &&
    !progress.helped
  )
    return false;
  if (progress.strokes && settings.enableStroke === false && !progress.light)
    return false;
  return Object.keys(progress).every((key) => {
    if (key === "assistance")
      return (
        progress.helped &&
        assistanceReasons.includes(progress.assistance!) &&
        (step.kind === "quiz" || step.kind === "fill")
      );
    if (key === "strokes")
      return (
        pen &&
        strokes !== undefined &&
        Number.isInteger(strokes) &&
        strokes >= 0 &&
        strokes < catalogById.get(step.id)!.strokes
      );
    if (key === "wrong")
      return (
        !!step.choices &&
        Array.isArray(wrong) &&
        wrong.length < step.choices.length &&
        new Set(wrong).size === wrong.length &&
        wrong.every((id) => id !== currentTarget && step.choices!.includes(id))
      );
    if (typeof progress[key as keyof StepProgress] !== "boolean") return false;
    if (key === "explored") return step.kind === "intro";
    if (key === "light") return pen;
    if (key === "assembled") return step.kind === "build";
    if (key === "extraTrace")
      return settings.enableStroke && progress.assembled;
    return (
      (key === "helped" || key === "example") &&
      ["quiz", "fill"].includes(step.kind)
    );
  });
}

// 当日计划是可以丢弃的缓存。损坏、过期或换档不影响已有学习记录与奖励。
export function restoreDaily(
  task: DailyTask | undefined,
  snapshot: Pick<AppSnapshot, "settings" | "learning">,
  profile?: string,
  today = dayKey(Date.now()),
): DailyTask | undefined {
  if (
    !task ||
    task.day !== today ||
    typeof task.profile !== "string" ||
    (profile && task.profile !== profile)
  )
    return;
  const { learning, settings } = snapshot;
  const done =
    validIds(task.done) &&
    task.done.length &&
    task.done.every((id) => learning.days[today]?.ids.includes(id))
      ? task.done
      : undefined;
  let round: DailyRound | undefined;
  try {
    if (task.round && validPlan(task.round, settings, learning))
      round = task.round;
  } catch {
    // 不信任备份中嵌套的步骤或备选项。
  }
  return done || round
    ? { day: today, profile: task.profile, done, round }
    : undefined;
}

export function updateRound(
  snapshot: AppSnapshot,
  id: string,
  index: number,
  event: RoundEvent,
  at: number,
): AppSnapshot {
  const task = snapshot.daily;
  const round = task?.round;
  if (
    !task ||
    !round ||
    round.id !== id ||
    round.index !== index ||
    task.day !== dayKey(at)
  )
    return snapshot;
  const step = round.steps[index];
  const target = step.id;
  const current = round.progress;
  const quiz = step.kind === "quiz" || step.kind === "fill";
  const pen = step.kind === "stroke" || current.extraTrace;
  let learning = snapshot.learning;
  const save = (patch: Partial<DailyRound>): AppSnapshot => ({
    ...snapshot,
    learning,
    daily: { ...task, round: { ...round, ...patch } },
  });
  const change = (patch: StepProgress) =>
    save({ progress: { ...current, ...patch } });
  if (event.type === "twins") {
    if (
      !round.twins ||
      event.pair.left.id !== round.twins[0] ||
      event.pair.right.id !== round.twins[1]
    )
      return snapshot;
    learning = recordBadge(reviewTwins(learning, event.pair), "twins", at);
    return save({ twins: undefined });
  }
  if (round.twins) return snapshot;
  switch (event.type) {
    case "explore":
      return step.kind === "intro" && !current.explored
        ? change({ explored: true })
        : snapshot;
    case "hint":
      return quiz &&
        (!current.assistance || (event.example && !current.example))
        ? change({
            helped: true,
            example: event.example,
            assistance:
              current.assistance ??
              event.reason ??
              (event.example ? "sample" : "picture"),
          })
        : snapshot;
    case "wrong": {
      const { choice } = event;
      if (
        !step.choices?.includes(choice) ||
        current.assembled ||
        current.wrong?.includes(choice)
      )
        return snapshot;
      const answer =
        step.kind === "build"
          ? builderOptions(
              catalogById.get(target)!,
              step.practice!,
              snapshot.settings.pace === "gentle",
            ).target
          : target;
      if (answer === choice) return snapshot;
      const wrong = [...(current.wrong ?? []), choice];
      if (!quiz) return change({ wrong });
      if (wrong.length === 1)
        learning = record(learning, target, "incorrect", at, {
          chosenId: choice,
        });
      return save({
        mistakes: [...new Set([...round.mistakes, target])],
        progress: { ...current, wrong, helped: true },
      });
    }
    case "built":
      if (step.kind !== "build" || current.assembled) return snapshot;
      learning = record(learning, target, "build", at);
      return change({ assembled: true });
    case "trace":
      return current.assembled && snapshot.settings.enableStroke
        ? change({ extraTrace: true })
        : snapshot;
    case "pen":
      return pen &&
        Number.isInteger(event.strokes) &&
        event.strokes >= (current.strokes ?? 0) &&
        event.strokes < catalogById.get(target)!.strokes
        ? change({
            strokes: event.strokes,
            light: event.light || !!current.light,
          })
        : snapshot;
    case "next":
      if (quiz) {
        if (!event.result) return snapshot;
        const assisted =
          current.helped ||
          current.example ||
          current.wrong?.length ||
          !snapshot.settings.sound;
        learning = record(
          learning,
          target,
          assisted ? "assisted" : event.result,
          at,
          {
            assistance:
              current.assistance ??
              (!snapshot.settings.sound
                ? "muted"
                : current.wrong?.length
                  ? "retry"
                  : undefined),
            choices: step.choices?.length,
            sentence: step.kind === "fill",
            keepDue: round.mistakes.includes(target),
          },
        );
      } else if (step.kind === "intro") {
        learning = record(learning, target, "exposure", at);
      } else if (
        pen &&
        event.traced &&
        snapshot.settings.enableStroke &&
        !current.light
      ) {
        learning = record(learning, target, "stroke", at);
      } else if (step.kind === "build" && !current.assembled) return snapshot;
      if (round.revisit.includes(target))
        learning = recordBadge(learning, "revisit", at);
      if (index + 1 < round.steps.length)
        return save({ index: index + 1, progress: {} });
      // 先结算，再播放反馈。退到首页、重载或迟到的同题事件都不会再结算。
      return {
        ...snapshot,
        learning: recordBadge(
          finishSession(learning, round.ids, at),
          "learn",
          at,
        ),
        daily: {
          day: task.day,
          profile: task.profile,
          done: task.done ?? round.ids,
        },
      };
  }
}
