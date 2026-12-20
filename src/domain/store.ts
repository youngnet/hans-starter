import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { createSnapshot, parseBackup, type AppSnapshot } from "./storage";

export const APP_STORAGE_KEY = "little-hanzi-garden:v3";
const BACKUP = APP_STORAGE_KEY + ":backup";

// Web 仍比较当前原文，以便识别其他标签页或外部恢复写入的内容。
let lastWeb: string | null = null;
// undefined 表示尚未读取，null 表示没有可用的原生主记录。
let lastNative: string | null | undefined;

export function readAppSnapshot(): AppSnapshot {
  try {
    const raw = localStorage.getItem(APP_STORAGE_KEY);
    const primary = parseBackup(raw);
    lastWeb = primary ? raw : null;
    return (
      primary ?? parseBackup(localStorage.getItem(BACKUP)) ?? createSnapshot()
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
    if (current === lastWeb || parseBackup(current))
      localStorage.setItem(BACKUP, current);
    else if (!parseBackup(localStorage.getItem(BACKUP))) {
      // 保留损坏的原文以便排查，写入失败时也不会先清掉原文。
      localStorage.setItem(APP_STORAGE_KEY + ":damaged", current);
    }
  }
  localStorage.setItem(APP_STORAGE_KEY, raw);
  lastWeb = raw;
}

export function persistAppSnapshot(snapshot: AppSnapshot): Promise<void> {
  const raw = JSON.stringify(snapshot);
  saveWeb(raw);
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  return enqueueNative(async () => {
    if (lastNative === undefined) {
      const { value } = await Preferences.get({ key: APP_STORAGE_KEY });
      lastNative = parseBackup(value) ? value : null;
    }
    if (lastNative === raw) return;
    if (lastNative !== null)
      await Preferences.set({ key: BACKUP, value: lastNative });
    await Preferences.set({ key: APP_STORAGE_KEY, value: raw });
    lastNative = raw;
  });
}

export function hydrateNativeSnapshot(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  return enqueueNative(async () => {
    lastNative = undefined;
    let damaged = false;
    for (const key of [APP_STORAGE_KEY, BACKUP]) {
      const { value } = await Preferences.get({ key });
      if (value === null) continue;
      const snapshot = parseBackup(value);
      if (snapshot) {
        lastNative = key === APP_STORAGE_KEY ? value : null;
        saveWeb(JSON.stringify(snapshot));
        return;
      }
      damaged = true;
    }
    if (damaged) throw new Error("Unable to restore native app snapshot");
    lastNative = null;
  });
}
