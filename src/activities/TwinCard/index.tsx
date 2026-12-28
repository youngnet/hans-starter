import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";

import { speakCharacter, stopAudio } from "../../media/audioEngine";
import type { CharacterData, AppSettings } from "../../types";
import "./TwinCard.css";

const VIEWBOX_SIZE = 1024;
const SAMPLE_POINTS = 9;

type Point = readonly [number, number];
export type StrokeAsset = {
  strokes: string[];
  medians: Point[][];
};

export type TwinCardProps = {
  left: CharacterData;
  right: CharacterData;
  settings: AppSettings;
  paused: boolean;
  focusContinue?: boolean;
  showHand?: boolean;
  onExplore?: () => void;
  onContinue: () => void;
};

const EMPTY_ASSET: StrokeAsset = { strokes: [], medians: [] };

function isPoint(value: unknown): value is Point {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === "number" &&
    Number.isFinite(value[0]) &&
    typeof value[1] === "number" &&
    Number.isFinite(value[1])
  );
}

export function normaliseAsset(value: unknown): StrokeAsset | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as { strokes?: unknown; medians?: unknown };
  if (!Array.isArray(candidate.strokes) || !Array.isArray(candidate.medians))
    return null;
  const strokes: string[] = [];
  const medians: Point[][] = [];
  const length = Math.min(candidate.strokes.length, candidate.medians.length);
  for (let index = 0; index < length; index += 1) {
    const path = candidate.strokes[index];
    const median = candidate.medians[index];
    if (typeof path !== "string" || !path.trim() || !Array.isArray(median))
      continue;
    const points = median.filter(isPoint);
    if (points.length < 2) continue;
    strokes.push(path);
    medians.push(points);
  }
  return strokes.length ? { strokes, medians } : EMPTY_ASSET;
}

function pointAt(points: Point[], progress: number): Point {
  if (points.length === 1) return points[0];
  const scaled = progress * (points.length - 1);
  const index = Math.min(points.length - 2, Math.floor(scaled));
  const amount = scaled - index;
  const start = points[index];
  const end = points[index + 1];
  return [
    start[0] + (end[0] - start[0]) * amount,
    start[1] + (end[1] - start[1]) * amount,
  ];
}

function strokeDistance(left: Point[], right: Point[]) {
  let direct = 0;
  let reversed = 0;
  for (let index = 0; index < SAMPLE_POINTS; index += 1) {
    const progress = index / (SAMPLE_POINTS - 1);
    const a = pointAt(left, progress);
    const b = pointAt(right, progress);
    const reverse = pointAt(right, 1 - progress);
    direct += Math.hypot(a[0] - b[0], a[1] - b[1]);
    reversed += Math.hypot(a[0] - reverse[0], a[1] - reverse[1]);
  }
  return Math.min(direct, reversed) / SAMPLE_POINTS;
}

/**
 * Matches strokes by their actual median geometry. This keeps the extra
 * middle horizontal in 日/目 highlighted instead of assuming the last stroke
 * is always the difference.
 */
export function differenceStrokeIndices(left: StrokeAsset, right: StrokeAsset) {
  const pairs: { left: number; right: number; distance: number }[] = [];
  for (let leftIndex = 0; leftIndex < left.medians.length; leftIndex += 1)
    for (
      let rightIndex = 0;
      rightIndex < right.medians.length;
      rightIndex += 1
    ) {
      pairs.push({
        left: leftIndex,
        right: rightIndex,
        distance: strokeDistance(
          left.medians[leftIndex],
          right.medians[rightIndex],
        ),
      });
    }
  pairs.sort((a, b) => a.distance - b.distance);
  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();
  const matched: typeof pairs = [];
  for (const pair of pairs) {
    if (usedLeft.has(pair.left) || usedRight.has(pair.right)) continue;
    usedLeft.add(pair.left);
    usedRight.add(pair.right);
    matched.push(pair);
  }
  const leftDifferences = left.medians
    .map((_, index) => index)
    .filter((index) => !usedLeft.has(index));
  const rightDifferences = right.medians
    .map((_, index) => index)
    .filter((index) => !usedRight.has(index));

  // When both characters have the same number of strokes, call out only a
  // clearly different pair; unrelated shapes should remain calm and readable.
  if (!leftDifferences.length && !rightDifferences.length && matched.length) {
    const farthest = matched.reduce((a, b) =>
      b.distance > a.distance ? b : a,
    );
    if (farthest.distance > 105) {
      leftDifferences.push(farthest.left);
      rightDifferences.push(farthest.right);
    }
  }
  return { left: leftDifferences, right: rightDifferences };
}

function horizontal(median: Point[] | undefined) {
  if (!median || median.length < 2) return false;
  const first = median[0];
  const last = median[median.length - 1];
  return Math.abs(last[0] - first[0]) > Math.abs(last[1] - first[1]) * 1.7;
}

function observation(
  left: CharacterData,
  right: CharacterData,
  leftAsset: StrokeAsset | null | undefined,
  rightAsset: StrokeAsset | null | undefined,
  differences: ReturnType<typeof differenceStrokeIndices> | null,
) {
  if (
    leftAsset &&
    rightAsset &&
    differences &&
    differences.left.length + differences.right.length === 1
  ) {
    const extra = differences.left.length ? leftAsset : rightAsset;
    const index = differences.left.length
      ? differences.left[0]
      : differences.right[0];
    if (horizontal(extra.medians[index])) return "多出来的一横，找到了吗？";
  }
  if (left.char === right.char) return "双胞胎长得一样，再读一读吧。";
  return "找找看，哪一笔不一样？";
}

function loadAsset(id: string): Promise<StrokeAsset | null> {
  return fetch("/strokes/" + encodeURIComponent(id) + ".json")
    .then((response) => {
      if (!response.ok) throw Error("stroke asset unavailable");
      return response.json();
    })
    .then(normaliseAsset)
    .catch(() => null);
}

export default function TwinCard({
  left,
  right,
  settings,
  paused,
  focusContinue,
  showHand,
  onExplore,
  onContinue,
}: TwinCardProps) {
  const [assets, setAssets] = useState<{
    left: StrokeAsset | null;
    right: StrokeAsset | null;
  }>();
  const [showDifferences, setShowDifferences] = useState(true);
  const continued = useRef(false);
  useEffect(() => {
    let alive = true;
    continued.current = false;
    setAssets(undefined);
    setShowDifferences(true);
    Promise.all([loadAsset(left.id), loadAsset(right.id)]).then(
      ([nextLeft, nextRight]) => {
        if (alive) setAssets({ left: nextLeft, right: nextRight });
      },
    );
    return () => {
      alive = false;
    };
  }, [left.id, right.id]);

  useEffect(() => {
    if (!settings.sound || paused) stopAudio();
  }, [settings.sound, paused]);

  const differences = useMemo(
    () =>
      assets?.left && assets.right
        ? differenceStrokeIndices(assets.left, assets.right)
        : null,
    [assets],
  );
  const message = observation(
    left,
    right,
    assets?.left,
    assets?.right,
    differences,
  );

  function continueNow() {
    if (paused || continued.current) return;
    continued.current = true;
    stopAudio();
    onContinue();
  }

  function listen(character: CharacterData) {
    if (paused || !settings.sound) return;
    void Promise.resolve(speakCharacter(character.id)).catch(() => undefined);
  }

  function card(
    character: CharacterData,
    asset: StrokeAsset | null | undefined,
    differenceIndices: number[],
    side: "left" | "right",
  ) {
    return (
      <button
        className="twin-card-character"
        aria-label={"听" + character.char}
        disabled={paused}
        onClick={() => listen(character)}
      >
        <span className="twin-card-pinyin" aria-hidden="true">
          {settings.pinyin ? character.pinyin : ""}
        </span>
        {asset?.strokes.length ? (
          <svg
            className="twin-card-glyph"
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            role="img"
            aria-label={character.char + "的笔画"}
          >
            {asset.strokes.map((path, index) => (
              <path
                key={index}
                data-testid={`twin-stroke-${side}-${index}`}
                className={
                  "twin-stroke" +
                  (differenceIndices.includes(index) ? " is-difference" : "")
                }
                d={path}
                transform="translate(0 900) scale(1 -1)"
              />
            ))}
          </svg>
        ) : (
          <span className="twin-card-fallback-char" aria-hidden="true">
            {character.char}
          </span>
        )}
        <span className="twin-card-label">{character.char}</span>
      </button>
    );
  }

  return (
    <section
      className={"twin-card" + (showDifferences ? " show-differences" : "")}
      aria-label="双胞胎字找不同"
      onClickCapture={onExplore}
    >
      <div className="twin-card-heading">
        <span className="twin-card-kicker">字形小侦探</span>
        <h1>双胞胎字找不同</h1>
        <p>{message}</p>
      </div>
      <div className="twin-card-pair">
        {card(left, assets?.left, differences?.left ?? [], "left")}
        <span className="twin-card-vs" aria-hidden="true">
          ↔
        </span>
        {card(right, assets?.right, differences?.right ?? [], "right")}
      </div>
      <div className="twin-card-actions">
        <button
          className="twin-card-secondary"
          type="button"
          disabled={paused}
          onClick={() => setShowDifferences((visible) => !visible)}
          aria-pressed={showDifferences}
        >
          {showDifferences ? "收起差异" : "看看差异"}
        </button>
        <button
          className={
            "button primary twin-card-continue" +
            (focusContinue ? " rabbit-focus" : "") +
            (showHand ? " rabbit-point" : "")
          }
          type="button"
          onClick={continueNow}
          disabled={paused}
        >
          继续 <ArrowRight aria-hidden="true" size={23} weight="bold" />
        </button>
      </div>
      {paused && (
        <p className="twin-card-paused" role="status">
          先休息一下，回来再找。
        </p>
      )}
      {assets && (!assets.left || !assets.right) && (
        <p className="twin-card-fallback" role="status">
          笔画资料暂时没加载，也能找找字形。
        </p>
      )}
    </section>
  );
}
