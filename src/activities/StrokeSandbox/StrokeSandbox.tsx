import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { CharacterData } from "../../types";
import "./StrokeSandbox.css";

type Point = readonly [number, number];
type StrokeAsset = {
  id?: string;
  char?: string;
  strokes: string[];
  medians: Point[][];
};

type StrokeSandboxProps = {
  character: CharacterData;
  onComplete: () => void;
  onStroke: () => void;
  paused: boolean;
};

const VIEWBOX_SIZE = 1024;
const START_RADIUS = 145;
const TRACE_RADIUS = 155;
const END_RADIUS = 155;
const MIN_TRAVEL = 36;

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

function normaliseAsset(value: unknown): StrokeAsset {
  if (!value || typeof value !== "object") return EMPTY_ASSET;
  const candidate = value as {
    id?: unknown;
    char?: unknown;
    strokes?: unknown;
    medians?: unknown;
  };
  if (!Array.isArray(candidate.strokes) || !Array.isArray(candidate.medians))
    return EMPTY_ASSET;
  const strokes: string[] = [];
  const medians: Point[][] = [];
  for (let index = 0; index < candidate.strokes.length; index += 1) {
    const path = candidate.strokes[index];
    const median = candidate.medians[index];
    if (typeof path !== "string" || !path.trim() || !Array.isArray(median))
      continue;
    const points = median.filter(isPoint);
    if (points.length < 2) continue;
    strokes.push(path);
    medians.push(points.map(([x, y]) => [x, 900 - y] as const));
  }
  return {
    id: typeof candidate.id === "string" ? candidate.id : undefined,
    char: typeof candidate.char === "string" ? candidate.char : undefined,
    strokes,
    medians,
  };
}

function distance(a: Point, b: Point) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function closestOnSegment(point: Point, start: Point, end: Point) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const denominator = dx * dx + dy * dy;
  const t =
    denominator === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) /
              denominator,
          ),
        );
  const nearest: Point = [start[0] + dx * t, start[1] + dy * t];
  return { distance: distance(point, nearest), progress: t };
}

function closestOnMedian(point: Point, median: Point[]) {
  let best = { distance: Number.POSITIVE_INFINITY, progress: 0 };
  for (let index = 0; index < median.length - 1; index += 1) {
    const candidate = closestOnSegment(point, median[index], median[index + 1]);
    if (candidate.distance < best.distance) {
      best = {
        distance: candidate.distance,
        progress: index + candidate.progress,
      };
    }
  }
  return best;
}

function medianPath(median: Point[]) {
  return median
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x} ${y}`)
    .join(" ");
}

function relativeMedianPath(median: Point[]) {
  const [startX, startY] = median[0] ?? [0, 0];
  return median
    .map(
      ([x, y], index) =>
        `${index === 0 ? "M" : "L"}${x - startX} ${y - startY}`,
    )
    .join(" ");
}

function petalsFor(median: Point[], index: number) {
  const [x, y] = median[median.length - 1] ?? [512, 512];
  return (
    <g
      key={`petals-${index}`}
      transform={`translate(${x} ${y})`}
      aria-hidden="true"
    >
      <g className="stroke-sandbox-petals">
        {[0, 72, 144, 216, 288].map((angle) => (
          <ellipse
            key={`${index}-${angle}`}
            cx="0"
            cy="-22"
            rx="8"
            ry="21"
            transform={`rotate(${angle})`}
          />
        ))}
        <circle cx="0" cy="0" r="8" />
      </g>
    </g>
  );
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

export default function StrokeSandbox({
  character,
  onComplete,
  onStroke,
  paused,
}: StrokeSandboxProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drawing = useRef<{
    pointerId: number;
    strokeIndex: number;
    last: Point;
    maxProgress: number;
    travel: number;
    samples: number;
    failed: boolean;
  } | null>(null);
  const completionNotified = useRef(false);
  const [asset, setAsset] = useState<StrokeAsset>(EMPTY_ASSET);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [completedStrokes, setCompletedStrokes] = useState<number[]>([]);
  const [feedback, setFeedback] = useState("从萤火虫出发，沿着中间线慢慢写。");
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(false);
    setAsset(EMPTY_ASSET);
    setCompletedStrokes([]);
    setFeedback("从萤火虫出发，沿着中间线慢慢写。");
    drawing.current = null;
    completionNotified.current = false;
    fetch(`/strokes/${encodeURIComponent(character.id)}.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`stroke data ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((value) => {
        if (!alive) return;
        const nextAsset = normaliseAsset(value);
        setAsset(nextAsset);
        if (nextAsset.strokes.length === 0) setLoadError(true);
      })
      .catch(() => {
        if (alive) {
          setAsset(EMPTY_ASSET);
          setLoadError(true);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      drawing.current = null;
    };
  }, [character.id]);

  const pointFromEvent = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>): Point => {
      const rect = svgRef.current?.getBoundingClientRect();
      const width = rect?.width || VIEWBOX_SIZE;
      const height = rect?.height || VIEWBOX_SIZE;
      const renderedSize = Math.min(width, height);
      const offsetX = (width - renderedSize) / 2;
      const offsetY = (height - renderedSize) / 2;
      // 字库采用向上的 y 轴，字面框从 -124 到 900。将中轴线和轮廓映到同一 SVG 坐标系。
      return [
        ((event.clientX - (rect?.left ?? 0) - offsetX) / renderedSize) *
          VIEWBOX_SIZE,
        ((event.clientY - (rect?.top ?? 0) - offsetY) / renderedSize) *
          VIEWBOX_SIZE,
      ];
    },
    [],
  );

  useEffect(() => {
    if (paused) drawing.current = null;
  }, [paused]);

  const failStroke = useCallback(() => {
    drawing.current = null;
    setFeedback("再试一次，从萤火虫的位置出发。");
  }, []);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (
        drawing.current ||
        paused ||
        loading ||
        loadError ||
        completedStrokes.length >= asset.medians.length
      )
        return;
      const strokeIndex = completedStrokes.length;
      const median = asset.medians[strokeIndex];
      if (!median) return;
      const point = pointFromEvent(event);
      if (distance(point, median[0]) > START_RADIUS) {
        failStroke();
        return;
      }
      drawing.current = {
        pointerId: event.pointerId,
        strokeIndex,
        last: point,
        maxProgress: 0,
        travel: 0,
        samples: 1,
        failed: false,
      };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setFeedback("沿着虚线，慢慢写。");
    },
    [
      asset.medians,
      completedStrokes.length,
      failStroke,
      loadError,
      loading,
      paused,
      pointFromEvent,
    ],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      const active = drawing.current;
      if (!active || active.pointerId !== event.pointerId || paused) return;
      const median = asset.medians[active.strokeIndex];
      if (!median) return;
      const point = pointFromEvent(event);
      const nearest = closestOnMedian(point, median);
      if (
        nearest.distance > TRACE_RADIUS ||
        nearest.progress + 0.35 < active.maxProgress
      ) {
        active.failed = true;
        return;
      }
      active.maxProgress = Math.max(active.maxProgress, nearest.progress);
      active.travel += distance(active.last, point);
      active.last = point;
      active.samples += 1;
    },
    [asset.medians, paused, pointFromEvent],
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      const active = drawing.current;
      if (!active || active.pointerId !== event.pointerId) return;
      const median = asset.medians[active.strokeIndex];
      drawing.current = null;
      if (!median || paused) return;
      const point = pointFromEvent(event);
      const progress =
        median.length - 1 === 0 ? 0 : active.maxProgress / (median.length - 1);
      const isValid =
        !active.failed &&
        active.samples >= 2 &&
        active.travel >= MIN_TRAVEL &&
        progress >= 0.86 &&
        distance(point, median[median.length - 1]) <= END_RADIUS;
      if (!isValid) {
        failStroke();
        return;
      }
      setCompletedStrokes((previous) => [...previous, active.strokeIndex]);
      onStroke();
      const isComplete = active.strokeIndex >= asset.medians.length - 1;
      if (isComplete) {
        setFeedback("完成啦！");
        if (!completionNotified.current) {
          completionNotified.current = true;
          onComplete();
        }
      } else {
        setFeedback("太棒了，接着写下一笔。");
      }
    },
    [asset.medians, failStroke, onComplete, onStroke, paused, pointFromEvent],
  );

  const finished =
    asset.medians.length > 0 && completedStrokes.length >= asset.medians.length;
  const currentStroke = completedStrokes.length;

  return (
    <section
      className="stroke-sandbox"
      aria-label={`${character.char}描红练习`}
    >
      <div className="stroke-sandbox-heading">
        <div>
          <p className="stroke-sandbox-kicker">跟着萤火虫写</p>
          <h2>{character.char}</h2>
        </div>
        <p className="stroke-sandbox-feedback" aria-live="polite">
          {paused ? "画板已暂停" : feedback}
        </p>
      </div>
      <div className="stroke-sandbox-board-wrap">
        {loading && <p className="stroke-sandbox-state">正在准备笔画……</p>}
        {!loading && loadError && (
          <div
            className="stroke-sandbox-state stroke-sandbox-error"
            role="status"
          >
            <span className="stroke-sandbox-fallback-char" aria-hidden="true">
              {character.char}
            </span>
            <span>这次笔画还没准备好，请稍后再试。</span>
          </div>
        )}
        {!loading && !loadError && (
          <svg
            ref={svgRef}
            className={`stroke-sandbox-board${reducedMotion ? " is-reduced-motion" : ""}`}
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            role="img"
            aria-label={`${character.char}描红画板`}
            aria-describedby="stroke-sandbox-help"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={failStroke}
          >
            <rect
              className="stroke-sandbox-paper"
              x="18"
              y="18"
              width="988"
              height="988"
              rx="42"
            />
            <path
              className="stroke-sandbox-crosshair"
              d="M512 36V988 M36 512H988"
            />
            {asset.strokes.map((path, index) => (
              <path
                key={`guide-${index}`}
                data-testid={`stroke-guide-${index}`}
                className={`stroke-sandbox-guide ${index < currentStroke ? "is-complete" : ""}`}
                transform="translate(0 900) scale(1 -1)"
                d={path}
              />
            ))}
            {asset.medians.map((median, index) => (
              <path
                key={`median-${index}`}
                data-testid={`stroke-median-${index}`}
                className={`stroke-sandbox-median ${index < currentStroke ? "is-complete" : ""}`}
                d={medianPath(median)}
              />
            ))}
            {completedStrokes.map((index) =>
              petalsFor(asset.medians[index], index),
            )}
            {!finished && asset.medians[currentStroke] && (
              <g className="stroke-sandbox-firefly" aria-hidden="true">
                <circle
                  cx={asset.medians[currentStroke][0][0]}
                  cy={asset.medians[currentStroke][0][1]}
                  r="20"
                />
                {!reducedMotion && (
                  <circle
                    cx={asset.medians[currentStroke][0][0]}
                    cy={asset.medians[currentStroke][0][1]}
                    r="12"
                  >
                    <animateMotion
                      dur="1.8s"
                      repeatCount="indefinite"
                      path={relativeMedianPath(asset.medians[currentStroke])}
                    />
                  </circle>
                )}
              </g>
            )}
            {paused && (
              <rect
                className="stroke-sandbox-pause-shade"
                x="18"
                y="18"
                width="988"
                height="988"
                rx="42"
              />
            )}
          </svg>
        )}
        {paused && !loading && !loadError && (
          <div className="stroke-sandbox-paused" aria-hidden="true">
            画板已暂停
          </div>
        )}
      </div>
      <p className="stroke-sandbox-help" id="stroke-sandbox-help">
        看到萤火虫了吗？从它出现的地方开始，沿着虚线写一笔。
      </p>
    </section>
  );
}

export { normaliseAsset, closestOnMedian };
