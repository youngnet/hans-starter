import type { ActivityGuide, BadgeId, LearningEvent } from "../types";
import { scenes, type SceneId, type ParkEvent } from "../game/contracts";
import { createParkSession, transitionPark } from "../game/session";
import { unlockBooks } from "./bookProgress";
import { toggleAccessory, unlockGarden, type AccessoryId } from "./garden";
import {
  finishSession,
  recordSeconds,
  record,
  recordBadge,
  reviewTwins,
  type Evidence,
} from "./scheduler";
import type { TwinPair } from "./questions";
import { stampStation } from "./trail";
import type { AppSnapshot } from "./storage";

export type SnapshotAction = {
  at: number;
} & (
  | { type: "seconds"; seconds: number }
  | { type: "guide"; guide: ActivityGuide }
  | { type: "replace"; snapshot: AppSnapshot }
  | {
      type: "record";
      id: string;
      outcome: LearningEvent["outcome"];
      evidence?: Evidence;
    }
  | { type: "badge"; id: BadgeId }
  | { type: "twins"; pair: TwinPair }
  | { type: "finish"; ids: string[] }
  | { type: "park"; sceneId: SceneId; event: ParkEvent }
  | { type: "read"; bookId: string; page: number; finished: boolean }
  | { type: "stamp"; position: number }
  | { type: "wear"; id: AccessoryId }
  | { type: "discover"; char: string }
);

export function unlockRewards(snapshot: AppSnapshot, at: number) {
  return unlockGarden(unlockBooks(snapshot, at));
}

function stamp(snapshot: AppSnapshot, key: string, at: number) {
  return snapshot.stamps[key] !== undefined
    ? snapshot.stamps
    : { ...snapshot.stamps, [key]: at };
}

function updateScene(
  snapshot: AppSnapshot,
  { sceneId, event, at }: Extract<SnapshotAction, { type: "park" }>,
): AppSnapshot {
  const current = snapshot.scenes[sceneId] ?? createParkSession();
  const next = transitionPark(current, event, sceneId);
  if (next.session === current) return snapshot;
  let learning = next.records.reduce(
    (state, entry) =>
      record(
        state,
        entry.id,
        entry.outcome,
        at,
        event.type === "answer" ? { chosenId: event.id } : {},
      ),
    snapshot.learning,
  );
  const claimed = event.type === "claim" && current.phase === "reward";
  if (claimed) {
    const ids = Object.values(scenes[sceneId].interactions).map(
      (t) => t.characterId,
    );
    learning = recordBadge(finishSession(learning, ids, at), "scene", at);
  }
  return {
    ...snapshot,
    learning,
    stamps: claimed ? stamp(snapshot, "scene-" + sceneId, at) : snapshot.stamps,
    scenes: { ...snapshot.scenes, [sceneId]: next.session },
  };
}

function applyAction(
  snapshot: AppSnapshot,
  action: SnapshotAction,
): AppSnapshot {
  const { learning, settings } = snapshot;
  const { at } = action;
  switch (action.type) {
    case "seconds":
      return {
        ...snapshot,
        learning: recordSeconds(learning, action.seconds, at),
      };
    case "guide":
      return settings.heardGuides.includes(action.guide)
        ? snapshot
        : {
            ...snapshot,
            settings: {
              ...settings,
              heardGuides: [...settings.heardGuides, action.guide],
            },
          };
    case "record":
      return {
        ...snapshot,
        learning: record(
          learning,
          action.id,
          action.outcome,
          at,
          action.evidence,
        ),
      };
    case "badge":
      return { ...snapshot, learning: recordBadge(learning, action.id, at) };
    case "twins":
      return { ...snapshot, learning: reviewTwins(learning, action.pair) };
    case "finish":
      return { ...snapshot, learning: finishSession(learning, action.ids, at) };
    case "park":
      return updateScene(snapshot, action);
    case "read": {
      const { bookId, page, finished } = action;
      const entry = snapshot.books[bookId];
      if (!entry || (!finished && entry.page === page)) return snapshot;
      return {
        ...snapshot,
        learning: finished ? recordBadge(learning, "reader", at) : learning,
        stamps: finished
          ? stamp(snapshot, "book-" + bookId, at)
          : snapshot.stamps,
        books: {
          ...snapshot.books,
          [bookId]: {
            ...entry,
            page,
            readCount: entry.readCount + Number(finished),
          },
        },
      };
    }
    case "stamp":
      return stampStation(snapshot, action.position, at);
    case "wear":
      return toggleAccessory(snapshot, action.id);
    case "discover":
      return snapshot.magicDiscoveries.includes(action.char)
        ? snapshot
        : {
            ...snapshot,
            magicDiscoveries: [...snapshot.magicDiscoveries, action.char],
          };
    case "replace":
      return action.snapshot;
  }
}

export function snapshotReducer(previous: AppSnapshot, action: SnapshotAction) {
  const next = applyAction(previous, action);
  return action.type === "seconds" || previous.learning === next.learning
    ? next
    : unlockRewards(next, action.at);
}
