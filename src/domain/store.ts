import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { createSnapshot, parseBackup, type AppSnapshot } from "./storage";

export const APP_STORAGE_KEY = "little-hanzi-garden:v3";
const BACKUP = APP_STORAGE_KEY + ":backup";

export function readAppSnapshot(): AppSnapshot {
  try {
    return (
      parseBackup(localStorage.getItem(APP_STORAGE_KEY)) ??
      parseBackup(localStorage.getItem(BACKUP)) ??
      createSnapshot()
    );
  } catch {
    return createSnapshot();
  }
}

let nativeQueue = Promise.resolve();
function enqueueNative(operation: () => Promise<void>) {
  const next = nativeQueue.then(operation, operation);
  nativeQueue = next.catch(() => undefined);
  return next;
}

function saveWeb(raw: string) {
  const current = localStorage.getItem(APP_STORAGE_KEY);
  if (current === raw) return;
  if (current !== null) {
    if (parseBackup(current)) localStorage.setItem(BACKUP, current);
    else if (!parseBackup(localStorage.getItem(BACKUP))) {
      // 保留损坏的原文以便排查，写入失败时也不会先清掉原文。
      localStorage.setItem(APP_STORAGE_KEY + ":damaged", current);
    }
  }
  localStorage.setItem(APP_STORAGE_KEY, raw);
}

export function persistAppSnapshot(snapshot: AppSnapshot): Promise<void> {
  const raw = JSON.stringify(snapshot);
  saveWeb(raw);
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  return enqueueNative(async () => {
    const { value } = await Preferences.get({ key: APP_STORAGE_KEY });
    if (value === raw) return;
    if (value && parseBackup(value))
      await Preferences.set({ key: BACKUP, value });
    await Preferences.set({ key: APP_STORAGE_KEY, value: raw });
  });
}

export function hydrateNativeSnapshot(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  return enqueueNative(async () => {
    let damaged = false;
    for (const key of [APP_STORAGE_KEY, BACKUP]) {
      const { value } = await Preferences.get({ key });
      if (value === null) continue;
      const snapshot = parseBackup(value);
      if (snapshot) {
        saveWeb(JSON.stringify(snapshot));
        return;
      }
      damaged = true;
    }
    if (damaged) throw new Error("Unable to restore native app snapshot");
  });
}
