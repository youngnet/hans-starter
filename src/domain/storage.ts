import {
  BADGE_IDS,
  assistanceReasons,
  activityGuides,
  type LearningState,
  type AppSettings,
  type CharacterProgress,
} from "../types";
import {
  createParkSession,
  restoreParkSession,
  isValidStoredSession,
} from "../game/session";
import { sceneIds, type SceneId, type ParkSession } from "../game/contracts";
import {
  createAdventureProgress,
  migrateAdventure,
  isAdventureProgress,
  type AdventureProgress,
} from "../game/adventure/progress";
import { intervals, stages } from "./scheduler";
import { books } from "./bookProgress";
import { chapterEnds } from "./trail";
import { accessories, landmarks, type Wardrobe, type Landmark } from "./garden";
import { discoveryChars } from "../activities/MagicWorkbench/recipes";
import { catalogById } from "./catalog";
import { restoreDaily, type DailyTask } from "./daily";

export type AppSnapshot = {
  version: 3;
  daily?: DailyTask;
  wardrobe: Wardrobe;
  gardenDecor: Landmark["id"][];
  magicDiscoveries: string[];
  stamps: Record<string, number>;
  learning: LearningState;
  adventure: AdventureProgress;
  scenes: { park: ParkSession } & Partial<Record<SceneId, ParkSession>>;
  books: Record<
    string,
    {
      unlockedAt: number;
      readCount: number;
      page?: number;
      lastReadAt?: number;
    }
  >;
  settings: AppSettings;
};

export function createSnapshot(): AppSnapshot {
  return {
    version: 3,
    wardrobe: { unlocked: [], equipped: {} },
    gardenDecor: [],
    magicDiscoveries: [],
    stamps: {},
    learning: {
      progress: {},
      sessions: 0,
      badges: {},
      confusions: {},
      reviewedConfusions: {},
      parentKnown: [],
      days: {},
    },
    adventure: createAdventureProgress(),
    scenes: { park: createParkSession() },
    books: {},
    settings: {
      sound: true,
      pinyin: false,
      enableStroke: false,
      pace: "gentle",
      setupDone: true,
      heardGuides: [],
      dailyLimitMinutes: 15,
      limitBooks: false,
      bedtime: false,
      enableSfx: true,
      enableSpeakAlong: true,
      enableMicrophone: false,
      dailyNewLimit: 3,
      quizChoices: "auto",
      sessionMinutes: 5,
    },
  };
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
const count = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
const timestamp = (value: unknown) => count(value) && value <= 8.64e15;
const ids = (value: unknown) =>
  Array.isArray(value) &&
  value.every((id) => catalogById.has(id)) &&
  new Set(value).size === value.length;
function validSettings(value: unknown) {
  return (
    isRecord(value) &&
    [10, 15, 20, 30, "unlimited"].includes(value.dailyLimitMinutes as number) &&
    ["gentle", "steady"].includes(value.pace as string) &&
    uniqueList(value.heardGuides, activityGuides) &&
    (value.enableMicrophone === undefined ||
      typeof value.enableMicrophone === "boolean") &&
    (value.guidePractice === undefined ||
      (isRecord(value.guidePractice) &&
        Object.entries(value.guidePractice).every(
          ([key, n]) =>
            activityGuides.some((guide) => guide === key) && n === 1,
        ))) &&
    [
      "limitBooks",
      "bedtime",
      "setupDone",
      "sound",
      "pinyin",
      "enableStroke",
      "enableSfx",
      "enableSpeakAlong",
    ].every((k) => typeof value[k] === "boolean") &&
    [5, 8, 10].includes(value.sessionMinutes as number) &&
    [1, 2, 3].includes(value.dailyNewLimit as number) &&
    ["auto", 2, 3, 4].includes(value.quizChoices as number)
  );
}
function validHistory(p: CharacterProgress) {
  const events = p.history;
  if (
    !Array.isArray(events) ||
    !events.length ||
    events.length > 12 ||
    events.at(-1)?.at !== p.lastSeenAt
  )
    return false;
  if (
    events.some(
      (event, i) => !isRecord(event) || (i > 0 && event.at < events[i - 1].at),
    )
  )
    return false;
  const totals = {
    build: p.buildCount,
    incorrect: p.incorrectCount,
    independent: p.independentCount,
    assisted: p.assistedCount,
  };
  for (const [outcome, total] of Object.entries(totals)) {
    const n = events.filter((e) => e.outcome === outcome).length;
    if (n > total || (events.length < 12 && n !== total)) return false;
  }
  if (events.some((e) => e.outcome === "stroke") && !p.strokeCompleted)
    return false;
  const recent = events
    .filter((e) => ["incorrect", "independent", "assisted"].includes(e.outcome))
    .at(-1);
  return (
    !recent ||
    (recent.at === p.lastAttemptAt && recent.outcome === p.lastResult)
  );
}
function validProgress(id: string, raw: unknown) {
  if (!catalogById.has(id) || !isRecord(raw)) return false;
  const p = raw as CharacterProgress;
  const answered = p.independentCount + p.assistedCount;
  const attempted = answered + p.incorrectCount > 0;
  const within = (t: number) =>
    timestamp(t) && t >= p.firstSeenAt && t <= p.lastSeenAt;
  return (
    stages.includes(p.stage) &&
    intervals.includes(p.intervalDays) &&
    [p.firstSeenAt, p.lastSeenAt, p.dueAt].every(timestamp) &&
    p.firstSeenAt <= p.lastSeenAt &&
    [
      p.independentCount,
      p.assistedCount,
      p.incorrectCount,
      p.spacedStreak,
    ].every(count) &&
    p.spacedStreak <= p.independentCount &&
    count(p.buildCount) &&
    (!p.buildCount || !!catalogById.get(id)?.buildable) &&
    typeof p.strokeCompleted === "boolean" &&
    (p.stage !== "seed" || !attempted) &&
    (!(p.stage === "bud" || p.stage === "bloom") || p.independentCount >= 2) &&
    (p.stage === "bud"
      ? p.budSince !== undefined && within(p.budSince)
      : p.budSince === undefined) &&
    (answered
      ? p.completedAt !== undefined && within(p.completedAt)
      : p.completedAt === undefined) &&
    (p.lastIndependentAt === undefined
      ? p.spacedStreak === 0
      : within(p.lastIndependentAt) && p.independentCount > 0) &&
    (attempted
      ? p.lastAttemptAt !== undefined &&
        within(p.lastAttemptAt) &&
        ((p.lastResult === "independent" && p.independentCount > 0) ||
          (p.lastResult === "assisted" && p.assistedCount > 0) ||
          (p.lastResult === "incorrect" && p.incorrectCount > 0))
      : p.lastAttemptAt === undefined && p.lastResult === undefined) &&
    validHistory(p) &&
    p.history.every(
      (e) =>
        isRecord(e) &&
        within(e.at) &&
        [
          "stroke",
          "build",
          "exposure",
          "incorrect",
          "assisted",
          "independent",
        ].includes(e.outcome) &&
        (e.assistance === undefined ||
          (e.outcome === "assisted" &&
            assistanceReasons.includes(e.assistance))) &&
        (e.chosenId === undefined ||
          (e.outcome === "incorrect" &&
            e.chosenId !== id &&
            catalogById.has(e.chosenId))),
    )
  );
}
function validPairs(raw: unknown, totals?: LearningState["confusions"]) {
  return (
    isRecord(raw) &&
    Object.entries(raw).every(
      ([id, row]) =>
        catalogById.has(id) &&
        isRecord(row) &&
        Object.entries(row).every(
          ([other, n]) =>
            other !== id &&
            catalogById.has(other) &&
            count(n) &&
            n > 0 &&
            (!totals || n <= (totals[id]?.[other] ?? 0)),
        ),
    )
  );
}
function uniqueList(
  value: unknown,
  allowed: readonly string[],
): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((id) => allowed.includes(id)) &&
    new Set(value).size === value.length
  );
}
function validWardrobe(value: unknown) {
  if (!isRecord(value) || !isRecord(value.equipped)) return false;
  const unlocked = value.unlocked;
  if (
    !uniqueList(
      unlocked,
      accessories.map((a) => a.id),
    )
  )
    return false;
  return Object.entries(value.equipped).every(
    ([slot, id]) =>
      typeof id === "string" &&
      unlocked.includes(id) &&
      accessories.some((a) => a.slot === slot && a.id === id),
  );
}

function isSnapshot(
  value: Record<string, unknown>,
): value is Record<string, unknown> & AppSnapshot {
  const l = value.learning;
  return (
    value.version === 3 &&
    validWardrobe(value.wardrobe) &&
    uniqueList(
      value.gardenDecor,
      landmarks.map((d) => d.id),
    ) &&
    uniqueList(value.magicDiscoveries, discoveryChars) &&
    isRecord(value.stamps) &&
    Object.entries(value.stamps).every(
      ([key, at]) =>
        timestamp(at) &&
        (sceneIds.some((id) => key === "scene-" + id) ||
          books.some((b) => key === "book-" + b.id) ||
          chapterEnds.some((end) => key === "station-" + end.position)),
    ) &&
    validSettings(value.settings) &&
    isRecord(l) &&
    count(l.sessions) &&
    ids(l.parentKnown) &&
    isRecord(l.progress) &&
    Object.entries(l.progress).every(([id, p]) => validProgress(id, p)) &&
    isRecord(l.badges) &&
    Object.entries(l.badges).every(
      ([id, b]) =>
        BADGE_IDS.some((k) => k === id) &&
        isRecord(b) &&
        timestamp(b.earnedAt) &&
        (id.startsWith("theme-")
          ? [1, 2, 3].includes(b.tier as number)
          : b.tier === undefined) &&
        (b.upgradedAt === undefined || timestamp(b.upgradedAt)) &&
        (b.featuredId === undefined || catalogById.has(b.featuredId as string)),
    ) &&
    validPairs(l.confusions) &&
    validPairs(
      l.reviewedConfusions,
      l.confusions as LearningState["confusions"],
    ) &&
    isRecord(l.days) &&
    Object.keys(l.days).length <= 366 &&
    Object.entries(l.days).every(
      ([key, d]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
        new Date(key).toISOString().slice(0, 10) === key &&
        isRecord(d) &&
        count(d.sessions) &&
        (d.seconds === undefined || (count(d.seconds) && d.seconds <= 90000)) &&
        (d.sessions > 0 ||
          (count(d.seconds) &&
            d.seconds > 0 &&
            Array.isArray(d.ids) &&
            !d.ids.length)) &&
        ids(d.ids),
    ) &&
    isAdventureProgress(value.adventure) &&
    isRecord(value.scenes) &&
    isValidStoredSession(value.scenes.park) &&
    Object.entries(value.scenes).every(
      ([id, s]) =>
        sceneIds.includes(id as SceneId) &&
        isValidStoredSession(s, id as SceneId),
    ) &&
    isRecord(value.books) &&
    Object.entries(value.books).every(([id, b]) => {
      const book = books.find((b) => b.id === id);
      return (
        book &&
        isRecord(b) &&
        timestamp(b.unlockedAt) &&
        (b.lastReadAt === undefined || timestamp(b.lastReadAt)) &&
        count(b.readCount) &&
        (b.page === undefined || (count(b.page) && b.page < book.pages.length))
      );
    })
  );
}
export function parseBackup(raw: string | null): AppSnapshot | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!isRecord(v) || v.version !== 3) return null;
    // 首批真机 v3 只有一枚胸针。仅归一化该格式，不能把受损的新衣橱当成空存档。
    if (
      !("wardrobe" in v) &&
      !("gardenDecor" in v) &&
      !("magicDiscoveries" in v) &&
      typeof v.flowerUnlocked === "boolean" &&
      typeof v.flowerEquipped === "boolean" &&
      (!v.flowerEquipped || v.flowerUnlocked)
    ) {
      v.wardrobe = {
        unlocked: v.flowerUnlocked ? ["flower"] : [],
        equipped: v.flowerEquipped ? { neck: "flower" } : {},
      };
      v.gardenDecor = [];
      v.magicDiscoveries = [];
      delete v.flowerEquipped;
      delete v.flowerUnlocked;
    }
    // 仅补齐旧版缺少的字段，不覆盖已有但损坏的进度。
    if (!("adventure" in v)) v.adventure = createAdventureProgress();
    else v.adventure = migrateAdventure(v.adventure);
    if (isRecord(v.settings))
      v.settings = {
        dailyLimitMinutes: 15,
        limitBooks: false,
        bedtime: false,
        pace: "steady",
        setupDone: true,
        heardGuides: [],
        ...v.settings,
      };
    if (!isSnapshot(v)) return null;
    v.settings.setupDone = true;
    if (v.daily) v.daily = restoreDaily(v.daily, v);
    for (const id of sceneIds) {
      const s = v.scenes[id];
      if (s) v.scenes[id] = restoreParkSession(s, id);
    }
    return v;
  } catch {
    return null;
  }
}
