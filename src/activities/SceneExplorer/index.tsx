import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { motion } from "motion/react";
import RabbitCompanion, { type RabbitMood } from "../../media/RabbitCompanion";
import "./SceneExplorer.css";

export type ScenePoint = { x: number; y: number; radius: number };

export type SceneNode = ScenePoint & {
  id?: string;
  label?: string;
};

export type SceneInteraction<TAction extends string = string> = {
  source: string;
  target: string;
  action: TAction;
  sourceLabel: string;
  targetLabel: string;
  completion: string;
  selectedFeedback?: string;
  actingFeedback?: string;
  dropFeedback?: string;
  cancelFeedback?: string;
  duration?: number;
  reducedDuration?: number;
  effect?: string;
  actorMood?: RabbitMood;
  actorPosition?: { x: number; y: number };
};

export type SceneDefinition<TAction extends string = string> = {
  id?: string;
  background: string;
  backgroundAlt?: string;
  width?: number;
  height?: number;
  objects: Record<string, SceneNode>;
  targets: Record<string, SceneNode>;
  interactions: Record<string, SceneInteraction<TAction>>;
  actor?: {
    position: { x: number; y: number };
    size?: { width: number; height: number };
  };
};

export type SceneExplorerRenderContext<TAction extends string = string> = {
  interaction: SceneInteraction<TAction>;
  interactionId: string;
  object: SceneNode;
  target: SceneNode;
  selected: boolean;
  dragging: boolean;
  acting: boolean;
  completed: boolean;
  paused: boolean;
  reducedMotion: boolean;
};

export type SceneExplorerProps<TAction extends string = string> = {
  helpLevel?: number;
  onHelp?: () => void;
  onMove?: (busy: boolean) => void;
  scene: SceneDefinition<TAction>;
  interaction: string;
  completed: boolean;
  paused: boolean;
  reducedMotion: boolean;
  onAction: (action: TAction) => void;
  className?: string;
  classNamePrefix?: string;
  renderObject: (context: SceneExplorerRenderContext<TAction>) => ReactNode;
  renderTarget: (
    context: SceneExplorerRenderContext<TAction> & { targetId: string },
  ) => ReactNode;
  renderEffects?: (context: SceneExplorerRenderContext<TAction>) => ReactNode;
  renderActor?: (
    state: RabbitMood,
    context: SceneExplorerRenderContext<TAction>,
  ) => ReactNode;
};

const DEFAULT_WIDTH = 960;
const DEFAULT_HEIGHT = 600;

function toPercent(value: number, max: number) {
  return `${(value / max) * 100}%`;
}

export function toSceneWorldPoint(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
) {
  if (!rect.width || !rect.height) return undefined;
  return {
    x: ((clientX - rect.left) / rect.width) * width,
    y: ((clientY - rect.top) / rect.height) * height,
  };
}

export function SceneExplorer<TAction extends string = string>({
  scene,
  interaction: interactionId,
  completed,
  paused,
  reducedMotion,
  onAction,
  helpLevel = 0,
  onHelp,
  onMove,
  className = "",
  classNamePrefix = "scene",
  renderObject,
  renderTarget,
  renderEffects,
  renderActor,
}: SceneExplorerProps<TAction>) {
  const width = scene.width ?? DEFAULT_WIDTH;
  const height = scene.height ?? DEFAULT_HEIGHT;
  const current = scene.interactions[interactionId];
  const source = current ? scene.objects[current.source] : undefined;
  const target = current ? scene.targets[current.target] : undefined;
  const mountRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLButtonElement>(null);
  const targetRef = useRef<HTMLButtonElement>(null);
  const actionRef = useRef(onAction);
  const pausedRef = useRef(paused);
  const completedRef = useRef(completed);
  const reducedMotionRef = useRef(reducedMotion);
  const actionTimerRef = useRef<number | undefined>(undefined);
  const activePointerRef = useRef<
    | {
        id: number;
        startX: number;
        startY: number;
        offsetX: number;
        offsetY: number;
        moved: boolean;
      }
    | undefined
  >(undefined);
  const actionReportedRef = useRef(false);
  const dragConsumedRef = useRef(false);
  const actingRef = useRef(false);
  const selectedRef = useRef(false);
  const [selected, setSelected] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dragPosition, setDragPosition] = useState<{ x: number; y: number }>();
  const [targetReady, setTargetReady] = useState(false);
  const [acting, setActing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const progress = useRef(onMove);
  progress.current = onMove;
  useEffect(() => {
    progress.current?.(dragging || acting);
  }, [selected, dragging, acting]);

  actionRef.current = onAction;
  pausedRef.current = paused;
  completedRef.current = completed;
  reducedMotionRef.current = reducedMotion;

  const clearActionTimer = () => {
    if (actionTimerRef.current !== undefined)
      window.clearTimeout(actionTimerRef.current);
    actionTimerRef.current = undefined;
  };
  const updateSelection = (value: boolean) => {
    selectedRef.current = value;
    setSelected(value);
  };
  const clearPointer = () => {
    const pointer = activePointerRef.current;
    activePointerRef.current = undefined;
    if (pointer && mountRef.current?.hasPointerCapture?.(pointer.id)) {
      mountRef.current.releasePointerCapture(pointer.id);
    }
    setDragging(false);
    setTargetReady(false);
  };
  const resetInteraction = (message?: string) => {
    clearActionTimer();
    if (activePointerRef.current) dragConsumedRef.current = true;
    clearPointer();
    updateSelection(false);
    setDragPosition(undefined);
    actingRef.current = false;
    setActing(false);
    if (message) setFeedback(message);
  };
  const inputBlocked = () =>
    !current ||
    !source ||
    !target ||
    pausedRef.current ||
    completedRef.current ||
    actingRef.current ||
    actionReportedRef.current;
  const contextFor = (extra?: Partial<SceneExplorerRenderContext<TAction>>) =>
    ({
      interaction: current,
      interactionId,
      object: source,
      target,
      selected,
      dragging,
      acting,
      completed,
      paused,
      reducedMotion,
      ...extra,
    }) as SceneExplorerRenderContext<TAction>;
  const announce = (message: string) => setFeedback(message);
  const getStagePoint = (event: ReactPointerEvent<HTMLElement>) => {
    const rect = mountRef.current?.getBoundingClientRect();
    return rect
      ? toSceneWorldPoint(event.clientX, event.clientY, rect, width, height)
      : undefined;
  };
  const isInside = (x: number, y: number, point: ScenePoint) =>
    Math.hypot(x - point.x, y - point.y) <= point.radius;
  const clampObjectPosition = (point: { x: number; y: number }) => {
    const rect = mountRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return point;
    const art = sourceRef.current?.getBoundingClientRect();
    const halfWidth =
      Math.max(70, ((art?.width ?? 0) / rect.width) * (width / 2)) + 12;
    const halfHeight =
      Math.max(55, ((art?.height ?? 0) / rect.height) * (height / 2)) + 24;
    return {
      x: Math.max(halfWidth, Math.min(width - halfWidth, point.x)),
      y: Math.max(halfHeight, Math.min(height - halfHeight, point.y)),
    };
  };
  const isOverTarget = (point: { x: number; y: number }) => {
    if (
      !target ||
      point.x < 0 ||
      point.x > width ||
      point.y < 0 ||
      point.y > height
    )
      return false;
    const rect = mountRef.current?.getBoundingClientRect();
    const targetWidth = targetRef.current?.getBoundingClientRect().width ?? 0;
    const radius = rect?.width
      ? Math.max(target.radius, ((targetWidth / 2 + 8) / rect.width) * width)
      : target.radius;
    return isInside(point.x, point.y, { ...target, radius });
  };
  const reportAction = () => {
    if (
      pausedRef.current ||
      completedRef.current ||
      actionReportedRef.current ||
      !current
    )
      return;
    actionReportedRef.current = true;
    actingRef.current = false;
    setActing(false);
    updateSelection(false);
    setDragPosition(undefined);
    announce(current.completion);
    actionRef.current(current.action);
  };
  const startAction = () => {
    if (inputBlocked() || !current || !target) return;
    actingRef.current = true;
    setActing(true);
    updateSelection(false);
    setDragPosition(clampObjectPosition({ x: target.x, y: target.y - 38 }));
    setTargetReady(false);
    announce(current.actingFeedback ?? "慢慢来，一起完成这个小任务…");
    actionTimerRef.current = window.setTimeout(
      reportAction,
      reducedMotionRef.current
        ? (current.reducedDuration ?? 20)
        : (current.duration ?? 620),
    );
  };
  const handleSourceInput = () => {
    if (inputBlocked() || !current) return;
    updateSelection(true);
    announce(
      current.selectedFeedback ??
        `把${current.sourceLabel}拖到${current.targetLabel}，也可以点一点${current.targetLabel}。`,
    );
  };
  const handleTargetInput = () => {
    if (inputBlocked() || activePointerRef.current || !current) return;
    if (!selectedRef.current) {
      announce("先拿起物件，再选择目标位置。");
      return;
    }
    startAction();
  };
  const handleWrongTarget = () => {
    if (
      !inputBlocked() &&
      !activePointerRef.current &&
      selectedRef.current &&
      current
    ) {
      resetInteraction(
        current.dropFeedback ??
          `物件放回原处啦，把${current.sourceLabel}送到${current.targetLabel}试试。`,
      );
    }
  };
  const handleStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (
      inputBlocked() ||
      activePointerRef.current ||
      event.isPrimary === false ||
      event.button > 0 ||
      !source
    )
      return;
    const point = getStagePoint(event);
    if (!point) return;
    const button = (event.target as Element).closest("button");
    if (
      button
        ? button !== sourceRef.current
        : !isInside(point.x, point.y, source)
    )
      return;
    event.preventDefault();
    dragConsumedRef.current = false;
    handleSourceInput();
    activePointerRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: point.x - source.x,
      offsetY: point.y - source.y,
      moved: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* 捕获失败仍允许场景内拖动。 */
    }
  };
  const handleStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pointer = activePointerRef.current;
    if (!pointer || pointer.id !== event.pointerId || inputBlocked()) return;
    const point = getStagePoint(event);
    const rect = mountRef.current?.getBoundingClientRect();
    if (!point || !rect) return;
    if (
      !pointer.moved &&
      Math.hypot(
        event.clientX - pointer.startX,
        event.clientY - pointer.startY,
      ) < 6
    )
      return;
    pointer.moved = true;
    setDragging(true);
    const lift =
      event.pointerType === "touch" ? (44 / rect.height) * height : 0;
    setDragPosition(
      clampObjectPosition({
        x: point.x - pointer.offsetX,
        y: point.y - pointer.offsetY - lift,
      }),
    );
    setTargetReady(isOverTarget(point));
  };
  const handleStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pointer = activePointerRef.current;
    if (!pointer || pointer.id !== event.pointerId || inputBlocked()) return;
    const point = getStagePoint(event);
    clearPointer();
    if (!pointer.moved) return;
    dragConsumedRef.current = true;
    if (point && isOverTarget(point)) startAction();
    else
      resetInteraction(
        current?.dropFeedback ?? "物件放回原处啦，可以再拿起来。",
      );
  };
  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current?.id === event.pointerId)
      resetInteraction(
        current?.cancelFeedback ?? "物件放回原处啦，可以再拿起来。",
      );
  };

  useEffect(() => {
    actionReportedRef.current = false;
    resetInteraction();
    setFeedback("");
    return () => clearActionTimer();
    // Interaction changes reset the single-submit guard and drag state.
  }, [interactionId]);
  useEffect(() => {
    if (paused) resetInteraction("游戏已暂停");
    else if (feedback === "游戏已暂停") setFeedback("");
  }, [paused]);
  useEffect(() => {
    if (completed) resetInteraction();
  }, [completed]);
  useEffect(() => {
    const cancel = () => {
      if (activePointerRef.current || actingRef.current)
        resetInteraction("物件放回原处啦，可以再拿起来。");
    };
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, []);

  if (!current || !source || !target) return null;
  const visibleFeedback = !paused && feedback === "游戏已暂停" ? "" : feedback;
  const status = paused
    ? "游戏已暂停"
    : completed
      ? current.completion
      : targetReady
        ? `松手吧，把${current.sourceLabel}放到${current.targetLabel}。`
        : visibleFeedback ||
          `按住${current.sourceLabel}，拖到${current.targetLabel}。`;
  const positionStyle = (point: { x: number; y: number }) => ({
    left: toPercent(point.x, width),
    top: toPercent(point.y, height),
    transform: "translate(-50%, -50%)",
  });
  const renderContext = contextFor();
  const guiding = !paused && !completed && !dragging && !acting;
  // The rabbit starts in the quiet zone, then walks to the configured safe
  // action point so it can react without covering the source or target.
  const actorPosition = acting
    ? (current.actorPosition ??
      scene.actor?.position ?? { x: width / 2, y: height / 2 })
    : (scene.actor?.position ?? { x: width / 2, y: height / 2 });
  const actorState =
    completed || actionReportedRef.current
      ? "happy"
      : acting
        ? (current.actorMood ?? "walk")
        : "idle";
  const actor = renderActor?.(actorState, renderContext) ?? (
    <RabbitCompanion
      mood={actorState}
      paused={paused}
      reducedMotion={reducedMotion}
    />
  );
  const labelForTarget = (targetId: string, node: SceneNode) =>
    node.label ??
    Object.values(scene.interactions).find((entry) => entry.target === targetId)
      ?.targetLabel ??
    targetId;

  return (
    <section
      className={`${classNamePrefix}-explorer ${className}`.trim()}
      aria-label="互动场景"
      aria-busy={acting}
    >
      <div
        className={`${classNamePrefix}-stage ${selected ? `${classNamePrefix}-has-selection` : ""} ${dragging ? `${classNamePrefix}-is-dragging` : ""} ${acting ? `${classNamePrefix}-is-acting ${classNamePrefix}-action-${current.effect ?? interactionId}` : ""}`}
        ref={mountRef}
        data-task={interactionId}
        data-scene-ready="true"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
        onClickCapture={(event) => {
          if (dragConsumedRef.current && event.detail > 0) {
            event.preventDefault();
            event.stopPropagation();
          }
          dragConsumedRef.current = false;
        }}
      >
        <div className={`${classNamePrefix}-world`} aria-hidden="true">
          <img
            className={`${classNamePrefix}-world-image`}
            src={scene.background}
            alt={scene.backgroundAlt ?? "场景背景"}
            draggable="false"
          />
          <motion.div
            className={`${classNamePrefix}-actor`}
            style={
              scene.actor?.size
                ? {
                    width: toPercent(scene.actor.size.width, width),
                    height: toPercent(scene.actor.size.height, height),
                  }
                : undefined
            }
            initial={positionStyle(actorPosition)}
            animate={positionStyle(actorPosition)}
            transition={{
              duration: reducedMotion || paused ? 0 : acting ? 0.42 : 0.2,
              ease: "easeInOut",
            }}
            aria-hidden="true"
          >
            {actor}
          </motion.div>
        </div>
        <div className={`${classNamePrefix}-control-row`} aria-label="场景操作">
          {guiding && onHelp && (
            <button
              type="button"
              aria-label="请场景里的小兔示范"
              className="scene-rabbit-help"
              style={positionStyle(actorPosition)}
              onClick={onHelp}
            />
          )}
          <button
            type="button"
            ref={sourceRef}
            data-guide={guiding && !selected ? helpLevel : undefined}
            className={`${classNamePrefix}-object ${classNamePrefix}-object-${current.source} ${selected ? `${classNamePrefix}-object-selected` : ""}`}
            style={positionStyle(dragPosition ?? source)}
            aria-label={`${current.sourceLabel}物件`}
            aria-pressed={selected}
            disabled={paused || completed || acting}
            onClick={handleSourceInput}
          >
            {renderObject(renderContext)}
          </button>
          <button
            type="button"
            ref={targetRef}
            data-guide={guiding && selected ? helpLevel : undefined}
            className={`${classNamePrefix}-target ${classNamePrefix}-target-${interactionId} ${selected ? `${classNamePrefix}-target-active` : ""} ${targetReady ? `${classNamePrefix}-target-ready` : ""}`}
            data-effect={current.effect}
            style={positionStyle(target)}
            aria-label={`${current.targetLabel}目标`}
            disabled={paused || completed || acting}
            onClick={handleTargetInput}
          >
            {renderTarget({ ...renderContext, targetId: current.target })}
          </button>
          {renderEffects?.(renderContext)}
          {guiding && !selected && helpLevel >= 3 && (
            <svg
              className="scene-example"
              aria-hidden="true"
              viewBox={`0 0 ${width} ${height}`}
            >
              <path
                d={`M${source.x} ${source.y} L${target.x} ${target.y}`}
                pathLength={1}
              />
              <circle cx={target.x} cy={target.y} r={target.radius} />
            </svg>
          )}
          {Object.entries(scene.targets).map(([targetId, otherTarget]) => {
            if (targetId === current.target) return null;
            return (
              <button
                key={targetId}
                type="button"
                className={`${classNamePrefix}-target ${classNamePrefix}-target-incorrect`}
                style={positionStyle(otherTarget)}
                aria-label={`${labelForTarget(targetId, otherTarget)}错误目标`}
                disabled={paused || completed || acting}
                onClick={handleWrongTarget}
              >
                {renderTarget({
                  ...renderContext,
                  targetId,
                  target: otherTarget,
                })}
              </button>
            );
          })}
        </div>
      </div>
      <p
        className={`${classNamePrefix}-status`}
        role="status"
        aria-live="polite"
      >
        {status}
      </p>
    </section>
  );
}

export default SceneExplorer;
