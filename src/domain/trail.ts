import { accessories, type AccessoryId } from "./garden";
import { books } from "./bookProgress";
import { chapters, stations, trailProgress } from "./catalog";
import { scenes, type SceneId } from "../game/contracts";
import type { AppSnapshot } from "./storage";

// 站号在四章之间连续。绘本沿线的位置按主线字数展示，实际解锁还要满足正文覆盖率。
const sceneStops: Partial<Record<number, SceneId>> = {
  2: "park",
  43: "farm",
  54: "kitchen",
  64: "living",
  77: "seasons",
};

function createRoute() {
  let letters = 0;
  return stations.map((station, index) => {
    const before = letters;
    letters += station.items.length;
    return {
      ...station,
      position: index + 1,
      scene: sceneStops[index + 1],
      accessory: accessories.find((a) => a.stop === index + 1),
      book: books.find((b) => b.threshold > before && b.threshold <= letters),
    };
  });
}
export const route = createRoute();
export function upcoming(
  completed: number,
  shelf: AppSnapshot["books"],
  unlocked: AccessoryId[],
) {
  for (const stop of route.slice(completed)) {
    const distance = stop.position - completed;
    const prize =
      stop.accessory && !unlocked.includes(stop.accessory.id)
        ? stop.accessory.name
        : stop.book && !shelf[stop.book.id]
          ? "绘本来信"
          : stop.scene
            ? scenes[stop.scene].name
            : route[stop.position]?.level !== stop.level
              ? chapters[stop.level - 1] + "终点"
              : null;
    if (prize) return { distance, prize };
  }
}

// 只给每章最后一站盖章，站号与地图保持一致。
export const chapterEnds = route.filter(
  (stop, i) => stop.level !== route[i + 1]?.level,
);

export function stampStation(
  s: AppSnapshot,
  position: number,
  at: number,
): AppSnapshot {
  const key = "station-" + position;
  if (
    s.stamps[key] !== undefined ||
    !chapterEnds.some((end) => end.position === position) ||
    trailProgress(s.learning).completed < position
  )
    return s;
  return { ...s, stamps: { ...s.stamps, [key]: at } };
}
