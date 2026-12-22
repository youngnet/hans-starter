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
  it("原生恢复后复用已验证的主记录并依次备份成功写入的版本", async () => {
    native.isNativePlatform.mockReturnValue(true);
    const a = createSnapshot();
    const b = makeSnapshot();
    preferences.get.mockResolvedValue({ value: JSON.stringify(a) });
    await hydrateNativeSnapshot();
    preferences.get.mockClear();
    await persistAppSnapshot(b);
    await persistAppSnapshot(b);
    await persistAppSnapshot(a);
    expect(preferences.get).not.toHaveBeenCalled();
    expect(preferences.set.mock.calls).toEqual([
      [{ key: APP_STORAGE_KEY + ":backup", value: JSON.stringify(a) }],
      [{ key: APP_STORAGE_KEY, value: JSON.stringify(b) }],
      [{ key: APP_STORAGE_KEY + ":backup", value: JSON.stringify(b) }],
      [{ key: APP_STORAGE_KEY, value: JSON.stringify(a) }],
    ]);
  });

  it("Web 连续写入跳过上次快照的解析，外部替换后重新校验", async () => {
    const a = createSnapshot();
    const b = makeSnapshot();
    await persistAppSnapshot(a);
    const parse = vi.spyOn(JSON, "parse");
    await persistAppSnapshot(b);
    expect(parse).not.toHaveBeenCalled();
    const other = JSON.stringify({
      ...a,
      settings: { ...a.settings, sound: false },
    });
    localStorage.setItem(APP_STORAGE_KEY, other);
    await persistAppSnapshot(b);
    expect(localStorage.getItem(APP_STORAGE_KEY + ":backup")).toBe(other);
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
    await hydrateNativeSnapshot();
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

  it("原生主记录写入失败，下次仍备份上一次成功的主记录", async () => {
    native.isNativePlatform.mockReturnValue(true);
    const initial = JSON.stringify(createSnapshot());
    preferences.get.mockResolvedValueOnce({ value: initial });
    await hydrateNativeSnapshot();
    preferences.set
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("主记录写入失败"));
    await expect(persistAppSnapshot(makeSnapshot())).rejects.toThrow(
      "主记录写入失败",
    );
    const latest = makeSnapshot();
    latest.learning.sessions = 5;
    await persistAppSnapshot(latest);
    expect(preferences.set.mock.calls.slice(-2)).toEqual([
      [{ key: APP_STORAGE_KEY + ":backup", value: initial }],
      [{ key: APP_STORAGE_KEY, value: JSON.stringify(latest) }],
    ]);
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

it("多孩存档独立备份，旧键归首个孩子，索引拒绝重名键或越界档案", async () => {
  const { readProfiles, saveProfiles } = await import("./store");
  native.isNativePlatform.mockReturnValue(false);
  localStorage.clear();
  const first = makeSnapshot();
  await persistAppSnapshot(first);
  const index = readProfiles();
  expect(index.current).toBe("default");
  const key = "kid-abc";
  const next = {
    current: key,
    profiles: [
      ...index.profiles,
      { id: key, name: "小熊", avatar: "bear" as const },
    ],
  };
  await saveProfiles(next);
  expect(readProfiles()).toEqual(next);
  await persistAppSnapshot(createSnapshot(), key);
  const other = makeSnapshot();
  other.learning.sessions = 10;
  await persistAppSnapshot(other, key);
  expect(readAppSnapshot(key).learning.sessions).toBe(10);
  expect(readAppSnapshot().learning.sessions).toBe(4);
  expect(
    JSON.parse(localStorage.getItem(APP_STORAGE_KEY + ":" + key + ":backup")!)
      .learning.sessions,
  ).toBe(0);
  await expect(
    saveProfiles({ ...next, profiles: [...next.profiles, ...next.profiles] }),
  ).rejects.toThrow();
  expect(readProfiles()).toEqual(next);
});
it("原生冷启动先读索引，再恢复对应孩子，索引缓存写失败不会切换原生档案", async () => {
  const { hydrateProfiles, readProfiles, saveProfiles } =
    await import("./store");
  localStorage.clear();
  native.isNativePlatform.mockReturnValue(true);
  preferences.get.mockReset().mockResolvedValue({ value: null });
  preferences.set.mockReset().mockResolvedValue(undefined);
  const id = "kid-native";
  const index = {
    current: id,
    profiles: [
      ...readProfiles().profiles,
      { id, name: "天天", avatar: "cat" as const },
    ],
  };
  preferences.get
    .mockResolvedValueOnce({ value: JSON.stringify(index) })
    .mockResolvedValueOnce({ value: JSON.stringify(makeSnapshot()) });
  await hydrateProfiles();
  expect(preferences.get.mock.calls).toEqual([
    [{ key: APP_STORAGE_KEY + ":profiles" }],
    [{ key: APP_STORAGE_KEY + ":" + id }],
  ]);
  expect(readProfiles().current).toBe(id);
  expect(readAppSnapshot(id).learning.sessions).toBe(4);
  expect(readAppSnapshot().learning.sessions).toBe(0);
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw Error("quota");
  });
  await expect(saveProfiles({ ...index, current: "default" })).rejects.toThrow(
    "quota",
  );
  expect(preferences.set).not.toHaveBeenCalled();
  expect(readProfiles().current).toBe(id);
  preferences.set.mockRejectedValueOnce(Error("disk"));
  await expect(saveProfiles({ ...index, current: "default" })).rejects.toThrow(
    "disk",
  );
  expect(readProfiles().current).toBe(id);
});
