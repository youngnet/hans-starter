import { useState, type ReactNode } from "react";
import { scenes } from "../contracts";
import type { ParkSceneProps, SceneId } from "../contracts";
import SceneExplorer, {
  type SceneExplorerRenderContext,
  toSceneWorldPoint,
} from "../../activities/SceneExplorer";
import "./ParkGame.css";

type SceneData = (typeof scenes)[SceneId];
type SceneInteractionData = SceneData["interactions"][string];
const PARK_SCENE = scenes.park;
const WORLD_WIDTH = PARK_SCENE.width ?? 960;
const WORLD_HEIGHT = PARK_SCENE.height ?? 600;

/** Compatibility layout export retained for existing smoke tests and callers. */
export const PARK_LAYOUT = {
  can: PARK_SCENE.objects.can,
  wood: PARK_SCENE.objects.wood,
  targets: PARK_SCENE.targets,
} as const;

export function toParkWorldPoint(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
) {
  return toSceneWorldPoint(clientX, clientY, rect, WORLD_WIDTH, WORLD_HEIGHT);
}

type SceneContext = SceneExplorerRenderContext;

function interactionData(context: SceneContext) {
  return context.interaction as SceneInteractionData;
}

function WateringCan({ filled }: { filled: boolean }) {
  // 两种姿态一起加载。满壶尚未就绪时保留空壶，避免松手瞬间出现空帧。
  const [ready, setReady] = useState(false);
  return (
    <>
      <img
        className="scene-piece park-object-art"
        hidden={filled && ready}
        src="/assets/game/pieces/can.webp"
        alt=""
        draggable={false}
      />
      <img
        className="scene-piece park-object-art park-full-can"
        hidden={!filled || !ready}
        src="/assets/game/pieces/full-can.webp"
        onLoad={() => setReady(true)}
        alt=""
        draggable={false}
      />
    </>
  );
}

function renderObject(context: SceneContext): ReactNode {
  const { art, source } = interactionData(context);
  if (art === "can" || art === "full-can")
    return <WateringCan filled={art === "full-can" || context.acting} />;
  const name = art === "picture" ? source : art;
  return (
    <img
      className="scene-piece park-object-art"
      src={`/assets/game/pieces/${name}.webp`}
      alt=""
      draggable={false}
    />
  );
}

function renderTarget({
  targetId,
}: SceneContext & { targetId: string }): ReactNode {
  return (
    <img
      className="scene-piece"
      src={`/assets/game/pieces/${targetId}.webp`}
      alt=""
      draggable={false}
    />
  );
}

function renderEffects(context: SceneContext): ReactNode {
  const interaction = interactionData(context);
  if (!context.acting || interaction.effect !== "rain") return null;
  const target = context.target;
  return (
    <div
      className="park-water-drops"
      style={{
        left: `${(target.x / WORLD_WIDTH) * 100}%`,
        top: `${(target.y / WORLD_HEIGHT) * 100}%`,
        transform: "translate(-50%, -50%)",
      }}
      aria-hidden="true"
    >
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

function sceneWithTargets(scene: SceneData, task: string) {
  const interaction = scene.interactions[task];
  if (!interaction?.alternative) return scene;
  const targetIds = new Set([interaction.target, interaction.alternative]);
  return {
    ...scene,
    targets: Object.fromEntries(
      Object.entries(scene.targets).filter(([id]) => targetIds.has(id)),
    ),
  };
}

export function ParkGame({
  task,
  completed,
  paused,
  reducedMotion,
  onAction,
  helpLevel,
  onMove,
  onHelp,
  sceneId = "park",
}: ParkSceneProps) {
  const scene = scenes[sceneId];
  const currentScene = sceneWithTargets(scene, task);
  const prefix = scene.interactions[task]?.art === "picture" ? "scene" : "park";
  return (
    <section
      className="park-game"
      aria-label={scene.label ?? scene.name ?? "互动场景"}
      aria-busy="false"
    >
      <SceneExplorer
        helpLevel={helpLevel}
        onMove={onMove}
        onHelp={onHelp}
        scene={currentScene}
        interaction={task}
        completed={completed}
        paused={paused}
        reducedMotion={reducedMotion}
        onAction={onAction}
        classNamePrefix={prefix}
        renderObject={renderObject}
        renderTarget={renderTarget}
        renderEffects={renderEffects}
      />
    </section>
  );
}
