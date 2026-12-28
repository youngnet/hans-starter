import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, MagicWand, SpeakerHigh } from "@phosphor-icons/react";
import { useReducedMotion } from "motion/react";
import type { CharacterData } from "../../types";
import { CharacterPicture } from "../../components/CharacterPicture";
import { getMorphStory } from "./morphData";
import "./MorphIntro.css";

export type MorphIntroProps = {
  item: CharacterData;
  paused: boolean;
  pinyin?: boolean;
  onStory: () => void;
  onChangeStep?: () => void;
  onReturn?: () => void;
};
type Asset = { strokes: string[]; medians: number[][][] };

// 两条折线在同一个坐标系里按弧长等距采样，只插值对应点，保留笔画的起落。
function sample(d: string) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  if (!path.getTotalLength) return [];
  const length = path.getTotalLength();
  if (!Number.isFinite(length) || length <= 0) return [];
  return Array.from({ length: 37 }, (_, i) => {
    const { x, y } = path.getPointAtLength((length * i) / 36);
    return [x, y];
  });
}
function polyline(points: number[][]) {
  return (
    "M " +
    points
      .map((p) => p.map((n) => Math.round(n * 10) / 10).join(" "))
      .join(" L ")
  );
}
export function interpolatePath(
  from: number[][],
  to: number[][],
  progress: number,
) {
  const round = (n: number) => Math.round(n * 10) / 10;
  let d = "";
  for (let i = 0; i < from.length; i++) {
    const [x, y] = from[i],
      [tx, ty] = to[i];
    d +=
      (i ? " L " : "M ") +
      round(x + (tx - x) * progress) +
      " " +
      round(y + (ty - y) * progress);
  }
  return d;
}
function morphPairs(contour: string, medians: number[][][]) {
  const from = contour
    .split(/(?=M)/)
    .map(sample)
    .filter((p) => p.length);
  const to = medians
    .map((points) => sample(polyline(points.map(([x, y]) => [x, 900 - y]))))
    .filter((p) => p.length);
  if (!from.length || !to.length) return [];
  // 一条轮廓可能对应多笔。将较短的那组按顺序复用，避免丢掉任何线段。
  const total = Math.max(from.length, to.length);
  return Array.from({ length: total }, (_, i) => {
    const a = from[Math.floor((i * from.length) / total)];
    const b = to[Math.floor((i * to.length) / total)];
    const distance = (points: number[][]) =>
      points.reduce(
        (sum, [x, y], j) => sum + Math.hypot(a[j][0] - x, a[j][1] - y),
        0,
      );
    const reversed = [...b].reverse();
    return [a, distance(b) <= distance(reversed) ? b : reversed];
  });
}
function clamp(n: number) {
  return Math.max(0, Math.min(1, n));
}
function stage(n: number) {
  return n < 0.34 ? 0 : n < 0.84 ? 1 : 2;
}
export default function MorphIntro({
  item,
  paused,
  pinyin = true,
  onStory,
  onChangeStep,
  onReturn,
}: MorphIntroProps) {
  const story = getMorphStory(item.id);
  const [asset, setAsset] = useState<Asset | null>();
  const [progress, setProgress] = useState(0);
  const reduced = useReducedMotion();
  const animation = useRef<number | undefined>(undefined);
  const announced = useRef(false);
  const lastStage = useRef(0);
  const stop = () => {
    if (animation.current !== undefined)
      cancelAnimationFrame(animation.current);
    animation.current = undefined;
  };
  useEffect(() => {
    let alive = true;
    setAsset(undefined);
    setProgress(0);
    announced.current = false;
    lastStage.current = 0;
    async function load() {
      try {
        const response = await fetch(
          "/strokes/" + encodeURIComponent(item.id) + ".json",
        );
        if (!response.ok) throw Error();
        const data: Asset = await response.json();
        if (
          !Array.isArray(data.strokes) ||
          !data.strokes.length ||
          !data.strokes.every(
            (s) => typeof s === "string" && s.startsWith("M"),
          ) ||
          !Array.isArray(data.medians) ||
          data.medians.length !== data.strokes.length ||
          !data.medians.every(
            (m) =>
              Array.isArray(m) &&
              m.length > 1 &&
              m.every(
                (p) =>
                  Array.isArray(p) &&
                  p.length === 2 &&
                  p.every(Number.isFinite),
              ),
          )
        )
          throw Error();
        if (alive) setAsset(data);
      } catch {
        if (alive) setAsset(null);
      }
    }
    void load();
    return () => {
      alive = false;
      stop();
    };
  }, [item.id]);
  useEffect(() => {
    if (paused) stop();
  }, [paused]);
  const picture = useMemo(() => <CharacterPicture item={item} />, [item]);
  const pairs = useMemo(
    () => (asset && story ? morphPairs(story.silhouette, asset.medians) : []),
    [story, asset],
  );
  if (!story) return null;
  function begin() {
    stop();
    if (!announced.current) {
      announced.current = true;
      onStory();
    }
  }
  function move(value: number) {
    const n = clamp(value);
    setProgress(n);
    if (stage(n) !== lastStage.current) {
      lastStage.current = stage(n);
      onChangeStep?.();
    }
  }
  function magic() {
    if (paused) return;
    begin();
    const target = progress < 0.5 ? 0.5 : progress < 1 ? 1 : 0;
    if (target === 0) {
      move(0);
      announced.current = false;
      return;
    }
    if (reduced) {
      move(target);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = clamp((now - start) / 820);
      move(progress + (target - progress) * t * t * (3 - 2 * t));
      animation.current = t < 1 ? requestAnimationFrame(tick) : undefined;
    };
    animation.current = requestAnimationFrame(tick);
  }
  const labels = ["实物图", story.sourceLabel, "规范楷书"];
  const current = labels[stage(progress)];
  const amount = clamp((progress - 0.5) * 2);
  const ink = clamp((amount - 0.55) / 0.45);
  return (
    <section className="morph-intro" aria-label={item.char + "的象形演变"}>
      <div className="morph-stage">
        <div
          className="morph-picture"
          style={{ opacity: 1 - clamp(progress * 2.4) }}
        >
          {picture}
        </div>
        <svg
          viewBox="0 0 1024 1024"
          role="img"
          aria-label={item.char + "从实物图变成" + current}
          data-testid="morph-svg"
        >
          <g
            fill="none"
            stroke={story.accent}
            strokeWidth="42"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={clamp((progress - 0.08) / 0.37) * (1 - ink)}
          >
            {amount > 0 && pairs.length ? (
              pairs.map(([a, b], i) => (
                <path key={i} d={interpolatePath(a, b, amount)} />
              ))
            ) : (
              <path d={story.silhouette} />
            )}
          </g>
          {asset ? (
            <g
              transform="translate(0 900) scale(1 -1)"
              fill="#304e3e"
              opacity={ink}
            >
              {asset.strokes.map((d, i) => (
                <path className="morph-regular-path" key={i} d={d} />
              ))}
            </g>
          ) : (
            ink > 0 && (
              <text className="morph-fallback" x="512" y="797" opacity={ink}>
                {item.char}
              </text>
            )
          )}
        </svg>
        {pinyin && <span>{item.pinyin}</span>}
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={progress === 1 ? 100 : Math.floor(progress * 100)}
        disabled={paused}
        aria-label="拖动小太阳查看汉字演变"
        aria-valuetext={current}
        onPointerDown={stop}
        onChange={(e) => {
          if (!paused) {
            begin();
            move(Number(e.currentTarget.value) / 100);
          }
        }}
      />
      <div className="morph-stops">
        {labels.map((label) => (
          <span
            key={label}
            aria-current={label === current ? "step" : undefined}
          >
            {label}
          </span>
        ))}
      </div>
      <p>{story.story}</p>
      <div className="morph-actions">
        <button
          className="button secondary"
          disabled={paused}
          onClick={() => {
            announced.current = true;
            onStory();
          }}
          aria-label={"再听小兔讲" + item.char + "的故事"}
        >
          <SpeakerHigh weight="fill" size={21} />
          听故事
        </button>
        <button
          className={
            progress === 1 && onReturn ? "button secondary" : "button primary"
          }
          disabled={paused}
          onClick={magic}
          aria-label="点击魔法棒推进汉字演变"
        >
          <MagicWand weight="duotone" size={24} />
          {progress === 1 ? "再来一次" : "变一变"}
        </button>
        {progress === 1 && onReturn && (
          <button
            className="button primary"
            onClick={onReturn}
            disabled={paused}
          >
            <ArrowLeft size={24} weight="bold" /> 回到字卡
          </button>
        )}
      </div>
      {asset === null && (
        <p role="status">字形资料暂时没加载，先看标准字也可以。</p>
      )}
    </section>
  );
}
