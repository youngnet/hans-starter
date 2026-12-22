import { useId, type ReactNode } from "react";
import type { Outfit } from "../../domain/garden";
import { mount, type Sprite } from "./equipment";
import { fits, type RabbitMood } from "./rig";

function Piece({ tile, sprite }: { tile: number; sprite: Sprite }) {
  const clipId = useId();
  const {
    draw: [x, y, width, height],
    crop,
    spin,
    clip,
  } = sprite;
  const cell = 1254 / 4;
  const [left, top, w, h] = crop ?? [0, 0, cell, cell];
  return (
    <g
      className={spin && "rabbit-wheel"}
      style={spin && { transformOrigin: `${spin[0]}px ${spin[1]}px` }}
      clipPath={clip && `url(#${clipId})`}
    >
      {clip && (
        <clipPath id={clipId}>
          <path d={clip} />
        </clipPath>
      )}
      <svg
        x={x}
        y={y}
        width={width}
        height={height}
        viewBox={`${(tile % 4) * cell + left} ${Math.floor(tile / 4) * cell + top} ${w} ${h}`}
        preserveAspectRatio="none"
        overflow="hidden"
      >
        <image href="/assets/garden/wardrobe.webp" width="1254" height="1254" />
      </svg>
    </g>
  );
}

function Gear({ gear }: { gear: ReturnType<typeof mount> }) {
  if (!gear) return null;
  const {
    at: [x, y, angle],
    scale = 1,
    item,
    sprites,
  } = gear;
  return (
    <g
      className="wearable"
      data-slot={item.slot}
      data-accessory={item.id}
      transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}
    >
      <g className="rabbit-trim">
        {sprites.map((sprite, i) => (
          <Piece key={i} sprite={sprite} tile={item.tile} />
        ))}
      </g>
    </g>
  );
}

// 图层保留原画坐标，关节绕自身支点旋转。嵌套的关节和装备自动继承父级变换。
function Bone({
  name,
  pivot,
  children,
}: {
  name: "head" | "arm" | "grip" | "free";
  pivot: [number, number, ...number[]];
  children: ReactNode;
}) {
  return (
    <g
      data-bone={name}
      style={{ transformOrigin: `${pivot[0]}px ${pivot[1]}px` }}
    >
      {children}
    </g>
  );
}

export function RabbitDoll({
  mood,
  outfit,
}: {
  mood: RabbitMood;
  outfit: Outfit;
}) {
  const fit = fits[mood];
  const [col, row] = fit.frame;
  const neck = mount(outfit, "neck", fit);
  const held = mount(outfit, "held", fit);
  const prefix = useId();
  const layer = (name: "head" | "paw" | "free" | "pack") => (
    <g clipPath={`url(#${prefix}-${name})`} className={`rabbit-${name}`}>
      <use href={`#${prefix}-fur`} />
    </g>
  );

  return (
    <svg className="rabbit-costume" viewBox="0 0 458 572.5" aria-hidden="true">
      <defs>
        <image
          id={`${prefix}-fur`}
          href="/assets/garden/rabbit.webp"
          width="1374"
          height="1145"
        />
        <clipPath id={`${prefix}-head`}>
          <path d={fit.head} />
        </clipPath>
        <clipPath id={`${prefix}-paw`}>
          <path d={fit.paw} />
        </clipPath>
        <clipPath id={`${prefix}-free`}>
          <path d={fit.free} />
        </clipPath>
        <clipPath id={`${prefix}-pack`}>
          <path d={fit.pack} />
        </clipPath>
      </defs>
      <g transform={`translate(${-458 * col} ${-572.5 * row})`}>
        {neck?.dyePack && layer("pack")}
        <Gear gear={neck} />
        <Bone name="arm" pivot={fit.shoulder}>
          <Bone name="grip" pivot={fit.grip}>
            <Gear gear={held} />
            {layer("paw")}
          </Bone>
        </Bone>
        <Bone name="head" pivot={fit.collar}>
          {layer("head")}
          <Gear gear={mount(outfit, "head", fit)} />
        </Bone>
        <Bone name="free" pivot={fit.freeShoulder}>
          {layer("free")}
        </Bone>
      </g>
    </svg>
  );
}
