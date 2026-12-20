import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSnapshot } from "./storage";
import { record } from "./scheduler";
import { createParkSession } from "../game/session";

const native = vi.hoisted(() => ({ isNativePlatform: vi.fn(() => false) }));
const preferences = vi.hoisted(() => ({
  get: vi.fn(async () => ({ value: null as string | null })),
  set: vi.fn(async () => undefined),
}));

vi.mock("@capacitor/core", () => ({ Capacitor: native }));
vi.mock("@capacitor/preferences", () => ({ Preferences: preferences }));

import {
  APP_STORAGE_KEY,
  hydrateNativeSnapshot,
  persistAppSnapshot,
  readAppSnapshot,
} from "./store";

const makeSnapshot = () => {
  const snap = createSnapshot();
  snap.learning = record(snap.learning, "shui", "independent", 10);
  snap.learning.sessions = 4;
  snap.scenes.park = { ...createParkSession(), phase: "quiz", heard: true };
  return snap;
};

describe("应用快照存储", () => {
  beforeEach(() => {
    localStorage.clear();
    native.isNativePlatform.mockReturnValue(false);
    preferences.get.mockReset().mockResolvedValue({ value: null });
    preferences.set.mockReset().mockResolvedValue(undefined);
  });

  it("从主快照恢复学习和公园状态，并清除未完成答题的听音证据", () => {
    localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(makeSnapshot()));

    expect(readAppSnapshot()).toEqual({
      ...makeSnapshot(),
      scenes: { park: { ...makeSnapshot().scenes.park, heard: false } },
    });
  });

  it("隔离旧存档，既不读取也不改动", async () => {
    const key = "little-hanzi-garden:app:v2";
    localStorage.setItem(key, "old");
    expect(readAppSnapshot()).toEqual(createSnapshot());
    await persistAppSnapshot(makeSnapshot());
    expect(localStorage.getItem(key)).toBe("old");
    expect(localStorage.getItem("little-hanzi-garden:v3")).toBeTruthy();
  });
  it("Web 只备份最近一次合法的快照", async () => {
    const a = makeSnapshot();
    await persistAppSnapshot(a);
    await persistAppSnapshot(createSnapshot());
    localStorage.setItem(APP_STORAGE_KEY, "bad");
    expect(readAppSnapshot().learning).toEqual(a.learning);
    await persistAppSnapshot(readAppSnapshot());
    expect(
      JSON.parse(localStorage.getItem(APP_STORAGE_KEY + ":backup")!),
    ).toEqual(a);
  });
  it("同步存储失败直接抛出，且不会继续调用 Preferences", () => {
    native.isNativePlatform.mockReturnValue(true);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    expect(() => persistAppSnapshot(makeSnapshot())).toThrow(
      "storage unavailable",
    );
    expect(preferences.get).not.toHaveBeenCalled();
    expect(preferences.set).not.toHaveBeenCalled();
  });

  it("native 写入串行，首个失败后后续写入仍可继续", async () => {
    native.isNativePlatform.mockReturnValue(true);
    const calls: string[] = [];
    let releaseFirst!: () => void;
    preferences.set.mockImplementation(async (...args: unknown[]) => {
      const { key, value } = args[0] as { key: string; value: string };
      calls.push(`${key}:${value}`);
      if (calls.length === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        throw new Error("first write failed");
      }
    });
    const first = persistAppSnapshot(makeSnapshot());
    const secondSnapshot = {
      ...makeSnapshot(),
      learning: { ...makeSnapshot().learning, sessions: 8 },
    };
    const second = persistAppSnapshot(secondSnapshot);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(calls).toHaveLength(1);
    releaseFirst();
    await expect(first).rejects.toThrow("first write failed");
    await expect(second).resolves.toBeUndefined();
    expect(
      calls.filter((call) => call.startsWith(APP_STORAGE_KEY)),
    ).toHaveLength(2);
  });

  it("native 有记录时以主记录恢复，不受旧 WebView cache 覆盖", async () => {
    native.isNativePlatform.mockReturnValue(true);
    const snapshot = makeSnapshot();
    localStorage.setItem(
      APP_STORAGE_KEY,
      JSON.stringify({ ...snapshot, learning: createSnapshot().learning }),
    );

    preferences.get.mockResolvedValue({ value: JSON.stringify(snapshot) });

    await hydrateNativeSnapshot();

    expect(readAppSnapshot()).toEqual({
      ...snapshot,
      scenes: { park: { ...snapshot.scenes.park, heard: false } },
    });
  });

  it("主记录损坏时使用上一次有效备份，主备份都损坏则抛错", async () => {
    native.isNativePlatform.mockReturnValue(true);
    const snapshot = makeSnapshot();
    preferences.get
      .mockResolvedValueOnce({ value: "bad primary" })
      .mockResolvedValueOnce({ value: JSON.stringify(snapshot) });

    await hydrateNativeSnapshot();
    expect(readAppSnapshot().learning.sessions).toBe(4);

    preferences.get
      .mockResolvedValueOnce({ value: "bad primary" })
      .mockResolvedValueOnce({ value: "bad backup" });
    await expect(hydrateNativeSnapshot()).rejects.toThrow();
  });

  it("native 嵌套损坏主记录使用完好 backup，且不覆盖 backup", async () => {
    native.isNativePlatform.mockReturnValue(true);
    const snapshot = makeSnapshot();
    const corrupted = {
      ...snapshot,
      learning: { ...snapshot.learning, progress: { shui: null } },
    };
    preferences.get.mockResolvedValueOnce({ value: JSON.stringify(corrupted) });
    preferences.get.mockResolvedValueOnce({ value: JSON.stringify(snapshot) });

    await hydrateNativeSnapshot();
    expect(readAppSnapshot().learning.sessions).toBe(4);

    preferences.set.mockClear();
    preferences.get.mockResolvedValueOnce({ value: JSON.stringify(corrupted) });
    await persistAppSnapshot({
      ...snapshot,
      learning: { ...snapshot.learning, sessions: 6 },
    });
    expect(preferences.set).toHaveBeenCalledTimes(1);
    expect(preferences.set).toHaveBeenCalledWith(
      expect.objectContaining({ key: APP_STORAGE_KEY }),
    );
  });

  it("浏览器普通模式不调用 Preferences，native 首次无记录正常返回", async () => {
    await expect(hydrateNativeSnapshot()).resolves.toBeUndefined();
    expect(preferences.get).not.toHaveBeenCalled();
  });
});

it("Web 主备均不可用时把原文留在隔离键，新的练习仍可保存", async () => {
  localStorage.clear();
  localStorage.setItem(APP_STORAGE_KEY, "损坏的原文");
  localStorage.setItem(APP_STORAGE_KEY + ":backup", "无法读取");
  await persistAppSnapshot(readAppSnapshot());
  expect(localStorage.getItem(APP_STORAGE_KEY + ":damaged")).toBe("损坏的原文");
  expect(localStorage.getItem(APP_STORAGE_KEY + ":backup")).toBe("无法读取");
  expect(readAppSnapshot()).toEqual(createSnapshot());
});
