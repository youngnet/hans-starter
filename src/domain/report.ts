import { dayKey } from "./scheduler";
import type { LearningState } from "../types";

export function weeklyReport(state: LearningState, now = Date.now()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  const since = dayKey(+start),
    today = dayKey(now);
  const days = Object.entries(state.days).filter(
    ([key]) => key >= since && key <= today,
  );
  const seconds = days.reduce((sum, [, day]) => sum + (day.seconds ?? 0), 0);
  const counts = new Map<
    string,
    { target: string; chosen: string; count: number }
  >();
  let sprouts = 0,
    blooms = 0;
  const tips = new Set<string>();
  for (const [id, p] of Object.entries(state.progress)) {
    if (p.firstSeenAt >= +start && p.firstSeenAt <= now && p.stage !== "seed")
      sprouts++;
    if (
      p.stage === "bloom" &&
      p.lastAttemptAt !== undefined &&
      p.lastAttemptAt >= +start &&
      p.lastAttemptAt <= now
    )
      blooms++;
    if (
      p.completedAt !== undefined &&
      p.completedAt >= +start &&
      p.completedAt <= now
    )
      tips.add(id);
    for (const event of p.history) {
      if (event.at < +start || event.at > now || !event.chosenId) continue;
      const key = [id, event.chosenId].sort().join(":");
      const pair = counts.get(key) ?? {
        target: id,
        chosen: event.chosenId,
        count: 0,
      };
      pair.count++;
      counts.set(key, pair);
    }
  }
  return {
    seconds,
    sprouts,
    blooms,
    tips: [...tips],
    pairs: [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 2),
  };
}
