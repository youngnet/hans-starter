import {
  useCallback,
  useEffect,
  useRef,
  useId,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { HandTap, Play } from "@phosphor-icons/react";
import { speakGuide } from "../../media/audioEngine";
import { useRabbitHelp, type HelpButton } from "../useRabbitHelp";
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
  onComplete: (traced: boolean) => void;
  startAt?: number;
  switched?: boolean;
  helpButton?: HelpButton;
  sound?: boolean;
  familiar?: boolean;
  onPractice?: (success: boolean) => void;
  onProgress?: (count: number, light: boolean) => void;
  onModeChange?: (mode: "light" | "unavailable") => void;
  onStroke: () => void;
  paused: boolean;
  light?: boolean;
  onMiss?: () => void;
};

const VIEWBOX_SIZE = 1024;
const START_RADIUS = 185;
const TRACE_RADIUS = 195;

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
  let length = 0;
  for (let i = 1; i < median.length; i++) {
    const segment = distance(median[i - 1], median[i]);
    const candidate = closestOnSegment(point, median[i - 1], median[i]);
    if (candidate.distance < best.distance)
      best = {
        distance: candidate.distance,
        progress: length + candidate.progress * segment,
      };
    length += segment;
  }
  return { ...best, progress: best.progress / (length || 1), length };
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
  light: lightOnly = false,
  onMiss,
  startAt = 0,
  switched,
  helpButton,
  sound,
  familiar,
  onPractice,
  onProgress,
  onModeChange,
}: StrokeSandboxProps) {
  const [tapInstead, setTapInstead] = useState(!!switched);
  const [watching, setWatching] = useState(false);
  const light = lightOnly || tapInstead;
  const svgRef = useRef<SVGSVGElement>(null);
  const drawing = useRef<{
    pointerId: number;
    strokeIndex: number;
    last: Point;
    maxProgress: number;
    travel: number;
    samples: number;
    points: Point[];
  } | null>(null);
  const clip = useId();
  const [ink, setInk] = useState<{ progress: number; points: Point[] } | null>(
    null,
  );
  const [misses, setMisses] = useState(0);
  const guidedStroke = useRef(false);
  const [flying, setFlying] = useState(false);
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
    setTapInstead(!!switched);
    setWatching(false);
    setFeedback(light ? "点亮萤火虫" : "从萤火虫出发，沿着中间线慢慢写。");
    setInk(null);
    setMisses(0);
    setFlying(false);
    drawing.current = null;
    completionNotified.current = false;
    guidedStroke.current = false;
    const request = new AbortController();
    const timeout = window.setTimeout(() => request.abort(), 8000);
    fetch(`/strokes/${encodeURIComponent(character.id)}.json`, {
      signal: request.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`stroke data ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((value) => {
        if (!alive) return;
        const nextAsset = normaliseAsset(value);
        setAsset(nextAsset);
        if (startAt > 0 && startAt < nextAsset.medians.length)
          setCompletedStrokes(Array.from({ length: startAt }, (_, i) => i));
        if (startAt >= nextAsset.strokes.length) setLoadError(true);
      })
      .catch(() => {
        if (alive) {
          setAsset(EMPTY_ASSET);
          setLoadError(true);
        }
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      window.clearTimeout(timeout);
      request.abort();
      drawing.current = null;
    };
  }, [character.id, lightOnly, startAt, switched]);

  useEffect(() => {
    if (!loading && loadError) onModeChange?.("unavailable");
  }, [loading, loadError, onModeChange]);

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

  const currentStroke = completedStrokes.length;
  const median = asset.medians[currentStroke];
  const help = useRabbitHelp({
    active: !loading && !paused && !!median && !ink && !flying && !watching,
    action: currentStroke,
    button: helpButton,
    onHelp(level) {
      if (level >= 2) guidedStroke.current = true;
      if (level >= 2 && !tapInstead) onPractice?.(false);
      if (level === 2 && sound) void speakGuide(light ? "light" : "stroke");
    },
  });
  const demonstrate = misses >= 2 || help.level === 3;
  const guideStart = demonstrate || help.level === 2;
  const showHand =
    !ink &&
    !flying &&
    !paused &&
    !watching &&
    (guideStart || (!familiar && currentStroke === 0 && light));

  function assist(auto: boolean) {
    if (paused || flying || !median) return;
    drawing.current = null;
    setInk(null);
    setMisses(0);
    setTapInstead(true);
    onModeChange?.("light");
    setWatching(auto);
    setFeedback(auto ? "看小兔写一遍" : "点亮下一笔");
    help.reset();
    onPractice?.(false);
    onProgress?.(currentStroke, true);
    if (sound && !auto) void speakGuide("light");
  }
  useEffect(() => {
    if (!watching || paused || !median || flying) return;
    const timer = window.setTimeout(
      () => setFlying(true),
      reducedMotion ? 300 : 100,
    );
    return () => window.clearTimeout(timer);
  }, [watching, paused, median, flying, reducedMotion]);

  useEffect(() => {
    if (!paused) return;
    drawing.current = null;
    setInk(null);
    setFlying(false);
    setWatching(false);
  }, [paused]);

  function finishStroke() {
    setInk(null);
    setFlying(false);
    if (completionNotified.current || !median || paused) return;
    setCompletedStrokes([...completedStrokes, currentStroke]);
    if (!tapInstead) onPractice?.(!misses && !guidedStroke.current);
    guidedStroke.current = false;
    setMisses(0);
    onStroke();
    if (currentStroke + 1 === asset.medians.length) {
      setFeedback("完成啦！");
      completionNotified.current = true;
      onComplete(!light && !watching);
    } else {
      onProgress?.(currentStroke + 1, light);
      setFeedback(
        watching
          ? "看小兔写一遍"
          : light
            ? "点亮下一笔"
            : "太棒了，接着写下一笔。",
      );
    }
  }

  // 同一根中线同时控制萤火虫飞行和底槽填色。暂停取消尚未落定的一笔。
  const finishRef = useRef(finishStroke);
  finishRef.current = finishStroke;
  useEffect(() => {
    if (!flying || paused) return;
    const timer = window.setTimeout(
      () => finishRef.current(),
      reducedMotion ? 0 : 620,
    );
    return () => window.clearTimeout(timer);
  }, [flying, paused, reducedMotion, character.id]);

  function failStroke() {
    setMisses(misses + 1);
    if (misses === 1) {
      if (!tapInstead) onPractice?.(false);
      onMiss?.();
    }
    drawing.current = null;
    setInk(null);
    setFeedback(light ? "点点发光的地方" : "再试一次，从萤火虫的位置出发。");
  }
  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (
      drawing.current ||
      watching ||
      flying ||
      paused ||
      !median ||
      event.isPrimary === false ||
      event.button > 0
    )
      return;
    const point = pointFromEvent(event);
    help.reset();
    if (
      distance(point, median[0]) >
      (guideStart ? START_RADIUS * 1.3 : START_RADIUS)
    ) {
      failStroke();
      return;
    }
    if (light) {
      setFlying(true);
      return;
    }
    drawing.current = {
      pointerId: event.pointerId,
      strokeIndex: currentStroke,
      last: point,
      maxProgress: 0,
      travel: 0,
      samples: 1,
      points: [point],
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setInk({ progress: 0, points: [point] });
    setFeedback("沿着虚线，慢慢写。");
  }
  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const active = drawing.current;
    if (!active || paused || active.pointerId !== event.pointerId) return;
    const point = pointFromEvent(event);
    const nearest = closestOnMedian(point, median);
    if (
      nearest.distance > TRACE_RADIUS ||
      nearest.progress + 0.12 < active.maxProgress ||
      (nearest.progress - active.maxProgress > 0.56 && nearest.length > 240)
    ) {
      setFeedback("回到发光的地方，继续写。");
      return;
    }
    active.travel += distance(active.last, point);
    active.last = point;
    active.samples++;
    active.maxProgress = Math.max(active.maxProgress, nearest.progress);
    active.points.push(point);
    setInk({ progress: active.maxProgress, points: active.points });
    setFeedback("沿着虚线，慢慢写。");
  }
  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const active = drawing.current;
    if (!active || active.pointerId !== event.pointerId || paused) return;
    handlePointerMove(event);
    drawing.current = null;
    const length = closestOnMedian(median[0], median).length;
    if (
      active.samples < 2 ||
      active.travel < Math.min(36, length * 0.5) ||
      active.maxProgress < 0.78 ||
      closestOnMedian(active.last, median).progress <=
        closestOnMedian(active.points[0], median).progress
    )
      return failStroke();
    finishStroke();
  }
  const finished =
    asset.medians.length > 0 && completedStrokes.length >= asset.medians.length;

  return (
    <section
      className="stroke-sandbox"
      aria-label={`${character.char}描红练习`}
      data-help={help.level}
    >
      <div className="stroke-sandbox-heading">
        <div>
          <h2>{character.char}</h2>
        </div>
        <p className="stroke-sandbox-feedback" aria-live="polite">
          {paused ? "画板已暂停" : loadError ? "点箭头接着玩" : feedback}
        </p>
        {median && !watching && !light && guideStart && (
          <button className="stroke-assist" onClick={() => assist(false)}>
            <HandTap size={23} weight="duotone" /> 改用点亮
          </button>
        )}
        {median && !watching && asset.medians.length >= 10 && (
          <button
            className="stroke-assist"
            onClick={() => assist(true)}
            disabled={paused || flying}
          >
            <Play size={21} weight="fill" /> 小兔写完
          </button>
        )}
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
            <span>这次笔画没准备好，先看看这个字吧。</span>
          </div>
        )}
        {!loading && !loadError && (
          <svg
            ref={svgRef}
            className={`stroke-sandbox-board${reducedMotion ? " is-reduced-motion" : ""}`}
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            role={light && !finished ? "button" : "img"}
            aria-label={
              light && !finished
                ? "点亮第" + (currentStroke + 1) + "笔"
                : character.char + "描红画板"
            }
            tabIndex={light && !finished ? 0 : undefined}
            onClick={(e) => {
              if (e.detail === 0 && light && !paused && !flying && !finished)
                setFlying(true);
            }}
            onKeyDown={(e) => {
              if (
                light &&
                !paused &&
                !flying &&
                !finished &&
                !e.repeat &&
                ["Enter", " "].includes(e.key)
              ) {
                e.preventDefault();
                setFlying(true);
              }
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={(e) => {
              if (drawing.current?.pointerId === e.pointerId) failStroke();
            }}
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
            {median && (ink || flying) && (
              <>
                <defs>
                  <clipPath id={clip}>
                    <path
                      transform="translate(0 900) scale(1 -1)"
                      d={asset.strokes[currentStroke]}
                    />
                  </clipPath>
                </defs>
                <path
                  d={medianPath(median)}
                  clipPath={`url(#${clip})`}
                  className={"stroke-fill" + (flying ? " flying" : "")}
                  pathLength={1}
                  strokeDasharray={flying ? "1 1" : ink?.progress + " 1"}
                />
                {ink && (
                  <path d={medianPath(ink.points)} className="live-ink" />
                )}
              </>
            )}
            {completedStrokes.map((index) =>
              petalsFor(asset.medians[index], index),
            )}
            {!finished && asset.medians[currentStroke] && (
              <g
                key={currentStroke + "-" + flying + "-" + demonstrate}
                className={
                  "stroke-sandbox-firefly" +
                  (demonstrate || help.level ? " show-start" : "")
                }
                aria-hidden="true"
              >
                <circle
                  cx={median[0][0]}
                  cy={median[0][1]}
                  r={guideStart ? 89 : help.level ? 72 : 52}
                />
                <circle cx={median[0][0]} cy={median[0][1]} r={light ? 33 : 24}>
                  {!reducedMotion &&
                    !paused &&
                    (!light || flying || demonstrate) && (
                      <animateMotion
                        dur={flying ? "0.62s" : "1.8s"}
                        repeatCount={flying ? 1 : 2}
                        fill={flying ? "freeze" : "remove"}
                        path={relativeMedianPath(median)}
                      />
                    )}
                </circle>
                {demonstrate && !ink && !flying && (
                  <path
                    className="stroke-example"
                    d={medianPath(median)}
                    pathLength={1}
                  />
                )}
                {showHand && (
                  <g
                    className="stroke-hand"
                    transform={`translate(${median[0][0]} ${median[0][1]})`}
                  >
                    <HandTap x={-76} y={-44} size={170} weight="fill" />
                  </g>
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
    </section>
  );
}

export { normaliseAsset, closestOnMedian };
