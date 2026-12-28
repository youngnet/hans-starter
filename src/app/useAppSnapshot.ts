import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { persistAppSnapshot, readAppSnapshot } from "../domain/store";
import type { AppSnapshot } from "../domain/storage";
import { restoreDaily, type DailyTask, type RoundEvent } from "../domain/daily";
import { snapshotReducer, unlockRewards } from "../domain/snapshotReducer";
import type { ActivityGuide, BadgeId, LearningOutcome } from "../types";
import type { Evidence } from "../domain/scheduler";
import type { TwinPair } from "../domain/questions";
import type { AccessoryId } from "../domain/garden";
import type { ParkEvent, SceneId } from "../game/contracts";
import type { AdventureAction } from "../game/adventure/progress";

function usePersistence(snapshot: AppSnapshot, profileId: string) {
  const [storageProblem, setStorageProblem] = useState(false);
  const pending = useRef<AppSnapshot | null>(null);
  const timer = useRef<number>(undefined);
  const lastScheduled = useRef<AppSnapshot>(undefined);
  const mounted = useRef(true);
  const generation = useRef(0);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const value = pending.current;
    if (!value) return;
    pending.current = null;
    const id = ++generation.current;
    const report = (failed: boolean) => {
      if (!mounted.current || id !== generation.current) return;
      if (failed && !pending.current) pending.current = value;
      setStorageProblem(failed);
    };
    try {
      void persistAppSnapshot(value, profileId).then(
        () => report(false),
        () => report(true),
      );
    } catch {
      report(true);
    }
  }, [profileId]);

  useLayoutEffect(() => {
    if (lastScheduled.current === snapshot) return;
    const first = !lastScheduled.current;
    const checkpoint =
      lastScheduled.current?.daily !== snapshot.daily ||
      lastScheduled.current?.adventure !== snapshot.adventure ||
      lastScheduled.current?.settings.enableMicrophone !==
        snapshot.settings.enableMicrophone;
    lastScheduled.current = snapshot;
    pending.current = snapshot;
    window.clearTimeout(timer.current);
    // 首次写入初始化 v3 并及时报告存储受限。之后只合并已提交的状态。
    if (first || checkpoint || document.visibilityState === "hidden") {
      flush();
    } else {
      timer.current = window.setTimeout(flush, 400);
    }
  }, [snapshot, flush]);

  useLayoutEffect(() => {
    mounted.current = true;
    // 隐藏时立即写入。若这次写入失败，恢复可见时重试尚未保存的版本。
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    const listener = Capacitor.isNativePlatform()
      ? NativeApp.addListener("pause", flush).catch(() => undefined)
      : undefined;
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
      void listener?.then((handle) => handle?.remove()).catch(() => undefined);
      mounted.current = false;
      flush();
    };
  }, [flush]);
  return storageProblem;
}

export function useAppSnapshot(profileId: string) {
  const [snapshot, dispatch] = useReducer(snapshotReducer, undefined, () => {
    const loaded = readAppSnapshot(profileId);
    loaded.daily = restoreDaily(loaded.daily, loaded, profileId);
    return unlockRewards(loaded, Date.now());
  });
  const storageProblem = usePersistence(snapshot, profileId);
  const actions = useMemo(
    () => ({
      setSnapshot: (snapshot: AppSnapshot) =>
        dispatch({ type: "replace", snapshot, at: Date.now() }),
      addSeconds: (seconds: number, at: number) =>
        dispatch({ type: "seconds", seconds, at }),
      practiceGuide: (guide: ActivityGuide, success: boolean) =>
        dispatch({ type: "guide", guide, success, at: Date.now() }),
      startDaily: (task: DailyTask) =>
        dispatch({ type: "startDaily", task, at: Date.now() }),
      daily: (id: string, index: number, event: RoundEvent) =>
        dispatch({ type: "daily", id, index, event, at: Date.now() }),
      wear: (id: AccessoryId) => dispatch({ type: "wear", id, at: Date.now() }),
      discover: (char: string) =>
        dispatch({ type: "discover", char, at: Date.now() }),
      stamp: (position: number) =>
        dispatch({ type: "stamp", position, at: Date.now() }),
      read: (bookId: string, page: number, finished = false) =>
        dispatch({ type: "read", bookId, page, finished, at: Date.now() }),
      park: (sceneId: SceneId, event: ParkEvent) =>
        dispatch({ type: "park", sceneId, event, at: Date.now() }),
      adventure: (action: AdventureAction) =>
        dispatch({ type: "adventure", action, at: Date.now() }),
      finish: (ids: string[]) =>
        dispatch({ type: "finish", ids, at: Date.now() }),
      onRecord: (id: string, outcome: LearningOutcome, evidence?: Evidence) =>
        dispatch({ type: "record", id, outcome, evidence, at: Date.now() }),
      onBuild: (id: string) =>
        dispatch({ type: "record", id, outcome: "build", at: Date.now() }),
      onStrokeComplete: (id: string) =>
        dispatch({ type: "record", id, outcome: "stroke", at: Date.now() }),
      onEarnBadge: (id: BadgeId, at: number) =>
        dispatch({ type: "badge", id, at }),
      onTwinsReviewed: (pair: TwinPair) =>
        dispatch({ type: "twins", pair, at: Date.now() }),
    }),
    [],
  );
  return { snapshot, actions, storageProblem };
}

export type SnapshotActions = ReturnType<typeof useAppSnapshot>["actions"];
