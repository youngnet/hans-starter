import audioRevision from "../data/audio-revision.json";
import type { Timing } from "./audioEngine";

type Timeline = Record<string, Timing[]>;
const pending = new Map<string, Promise<Timeline>>();

// 同一主题或绘本合并请求。离线文件缺失时沿用时长估算，下一次点读可重试。
export async function loadTimings(
  section: "books" | "sentences",
  group: string,
  key: string,
): Promise<Timing[]> {
  const url = `/audio/timings/${section}/${encodeURIComponent(group)}.json?v=${audioRevision.revision}`;
  let data = pending.get(url);
  if (!data) {
    data = fetch(url)
      .then(async (response) => {
        if (!response.ok) throw Error("无法读取时间轴");
        const value = await response.json();
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw Error("时间轴格式错误");
        return value as Timeline;
      })
      .catch(() => {
        pending.delete(url);
        return {};
      });
    pending.set(url, data);
  }
  const cues = (await data)[key];
  return Array.isArray(cues) &&
    cues.every(
      (c) =>
        c &&
        typeof c.text === "string" &&
        Number.isFinite(c.startMs) &&
        c.endMs > c.startMs,
    )
    ? cues
    : [];
}
