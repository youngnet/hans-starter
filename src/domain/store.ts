import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { createSnapshot, parseBackup, type AppSnapshot } from "./storage";

export const APP_STORAGE_KEY = "little-hanzi-garden:v3";
const INDEX = APP_STORAGE_KEY + ":profiles";
export const avatars = {
  rabbit: "🐰",
  bear: "🐻",
  cat: "🐱",
  panda: "🐼",
} as const;
export type Profile = {
  id: string;
  name: string;
  avatar: keyof typeof avatars;
};
export type ProfileIndex = { current: string; profiles: Profile[] };

function storageKey(id: string) {
  if (id === "default") return APP_STORAGE_KEY;
  if (!/^kid-[a-z0-9-]{1,40}$/.test(id)) throw new Error("无效的档案编号");
  return APP_STORAGE_KEY + ":" + id;
}
function validateIndex(index: ProfileIndex) {
  const profiles = index.profiles;
  if (
    !Array.isArray(profiles) ||
    profiles.length > 4 ||
    profiles[0]?.id !== "default" ||
    new Set(profiles.map((p) => p.id)).size !== profiles.length ||
    !profiles.some((p) => p.id === index.current) ||
    !profiles.every(
      (p) =>
        typeof p.id === "string" &&
        storageKey(p.id) &&
        typeof p.name === "string" &&
        p.name.trim().length > 0 &&
        p.name.length <= 12 &&
        Object.hasOwn(avatars, p.avatar),
    )
  )
    throw new Error("档案信息不完整");
  return index;
}
export function readProfiles(): ProfileIndex {
  try {
    const value = localStorage.getItem(INDEX);
    if (value) return validateIndex(JSON.parse(value));
  } catch {
    /* 索引不可用时保留所有原文，先使用最初的花园。 */
  }
  return {
    current: "default",
    profiles: [{ id: "default", name: "宝贝", avatar: "rabbit" }],
  };
}
export async function saveProfiles(index: ProfileIndex) {
  const value = JSON.stringify(validateIndex(index));
  if (!Capacitor.isNativePlatform()) {
    localStorage.setItem(INDEX, value);
    return;
  }
  await enqueueNative(async () => {
    const previous = localStorage.getItem(INDEX);
    localStorage.setItem(INDEX, value);
    try {
      await Preferences.set({ key: INDEX, value });
    } catch (error) {
      if (previous === null) localStorage.removeItem(INDEX);
      else localStorage.setItem(INDEX, previous);
      throw error;
    }
  });
}

// 按键保留最近验证的原文，切换孩子时旧档案的延迟写入不能串档。
const lastWeb = new Map<string, string | null>();
const nativeValues = new Map<string, string | null>();
export function readAppSnapshot(id = "default"): AppSnapshot {
  const key = storageKey(id);
  try {
    const raw = localStorage.getItem(key);
    const primary = parseBackup(raw);
    lastWeb.set(key, primary ? raw : null);
    return (
      primary ??
      parseBackup(localStorage.getItem(key + ":backup")) ??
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

function saveWeb(key: string, raw: string) {
  const current = localStorage.getItem(key);
  if (current === raw) return;
  if (current !== null) {
    if (current === lastWeb.get(key) || parseBackup(current))
      localStorage.setItem(key + ":backup", current);
    else if (!parseBackup(localStorage.getItem(key + ":backup")))
      localStorage.setItem(key + ":damaged", current);
  }
  localStorage.setItem(key, raw);
  lastWeb.set(key, raw);
}

export function persistAppSnapshot(
  snapshot: AppSnapshot,
  id = "default",
): Promise<void> {
  const key = storageKey(id);
  const raw = JSON.stringify(snapshot);
  saveWeb(key, raw);
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  return enqueueNative(async () => {
    let current = nativeValues.get(key);
    if (current === undefined) {
      const { value } = await Preferences.get({ key });
      current = parseBackup(value) ? value : null;
      nativeValues.set(key, current);
    }
    if (current === raw) return;
    if (current !== null)
      await Preferences.set({ key: key + ":backup", value: current });
    await Preferences.set({ key, value: raw });
    nativeValues.set(key, raw);
  });
}

export function hydrateNativeSnapshot(id = "default"): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  const primary = storageKey(id);
  return enqueueNative(async () => {
    nativeValues.delete(primary);
    let damaged = false;
    for (const key of [primary, primary + ":backup"]) {
      const { value } = await Preferences.get({ key });
      if (value === null) continue;
      const snapshot = parseBackup(value);
      if (snapshot) {
        nativeValues.set(primary, key === primary ? value : null);
        saveWeb(primary, JSON.stringify(snapshot));
        return;
      }
      damaged = true;
    }
    if (damaged) throw new Error("Unable to restore native app snapshot");
    nativeValues.set(primary, null);
  });
}

export async function hydrateProfiles() {
  if (!Capacitor.isNativePlatform()) return;
  const { value } = await Preferences.get({ key: INDEX });
  if (value !== null)
    localStorage.setItem(
      INDEX,
      JSON.stringify(validateIndex(JSON.parse(value))),
    );
  await hydrateNativeSnapshot(readProfiles().current);
}
