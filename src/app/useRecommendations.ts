import { useEffect, useMemo, useState } from "react";
import { course } from "../domain/catalog";
import { dailyJourney, dueItems } from "../domain/scheduler";
import type { LearningState } from "../types";

export function useRecommendations(
  state: LearningState,
  limit: number,
  size: number,
) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      let next = new Date(now).setHours(24, 0, 0, 0);
      for (const hour of [7, 20]) {
        const time = new Date(now).setHours(hour, 0, 0, 0);
        if (time > now) next = Math.min(time, next);
      }
      // 到期和逾期一天都会改变排序，不能等到下一个自然日。
      for (const { dueAt } of Object.values(state.progress)) {
        const boundary = dueAt > now ? dueAt : dueAt + 86_400_000;
        if (boundary > now) next = Math.min(next, boundary);
      }
      timer = window.setTimeout(refresh, next - now);
    }
    function refresh() {
      if (document.visibilityState !== "hidden") setClock(Date.now());
      schedule();
    }
    schedule();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [state.progress]);
  return useMemo(() => {
    const now = Date.now();
    return {
      due: dueItems(course, state, now),
      daily: dailyJourney(course, state, limit, now, size),
    };
  }, [state, limit, clock, size]);
}
