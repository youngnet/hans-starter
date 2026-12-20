import { useId } from "react";
import RabbitCompanion from "../../media/RabbitCompanion";

const scenes = {
  flower: ["让小花开起来", "小花开啦！"],
  wind: ["让树叶跳个舞", "树叶跳起舞啦！"],
  water: ["让水面画圈圈", "水面荡起小圆圈！"],
  bird: ["陪小鸟飞上天", "小鸟飞起来啦！"],
  fire: ["让小火苗跳舞", "小火苗跳起舞啦！"],
  fish: ["逗小鱼吐泡泡", "小鱼吐泡泡啦！"],
  bubbles: ["吹起彩色泡泡", "泡泡飞起来啦！"],
} as const;
export type Scene = keyof typeof scenes;
const byLetter: Record<string, Scene> = {
  花: "flower",
  风: "wind",
  水: "water",
  鸟: "bird",
  火: "fire",
  鱼: "fish",
};
export function sceneFor(char: string) {
  const name = byLetter[char] ?? "bubbles";
  const [invitation, celebration] = scenes[name];
  return { name, invitation, celebration, guide: `speak-${name}` as const };
}

function Bubbles({ paint, small = false }: { paint: string; small?: boolean }) {
  const circles = small
    ? [
        [157, 78, 10],
        [140, 48, 8],
        [163, 25, 13],
      ]
    : [
        [58, 113, 24],
        [142, 72, 33],
        [94, 38, 16],
        [162, 125, 12],
        [46, 58, 11],
      ];
  return circles.map(([cx, cy, r], i) => (
    <g key={i} transform={`translate(${cx} ${cy})`}>
      <g className="voice-bubble" style={{ animationDelay: i * 100 + "ms" }}>
        <circle r={r} fill={paint} stroke="#fffdf1" strokeWidth="2" />
        <ellipse
          fill="white"
          transform="rotate(40)"
          cy={-r * 0.65}
          rx={r * 0.32}
          ry={r * 0.14}
        />
      </g>
    </g>
  ));
}
function SceneArt({ scene }: { scene: Scene }) {
  const paint = useId();
  return (
    <svg
      className="voice-illustration"
      viewBox="0 0 200 170"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={paint} cx="44%" cy="38%" r="65%">
          <stop stopColor="#fff" stopOpacity=".4" />
          <stop offset=".5" stopColor="#9ce4f5" stopOpacity=".75" />
          <stop offset=".78" stopColor="#ffc0da" />
          <stop offset="1" stopColor="#fff8ac" />
        </radialGradient>
      </defs>
      {scene === "flower" && (
        <>
          <image
            className="voice-bud"
            href="/assets/game/pieces/bud.webp"
            x="31"
            y="19"
            width="138"
            height="138"
          />
          <image
            className="voice-petal"
            href="/assets/game/pieces/bloom.webp"
            x="22"
            y="4"
            width="156"
            height="156"
          />
        </>
      )}
      {scene === "bubbles" && <Bubbles paint={"url(#" + paint + ")"} />}
      {(scene === "water" || scene === "fish") && (
        <>
          <image
            href="/assets/game/pieces/ripple.webp"
            x="8"
            y="32"
            width="184"
            height="184"
          />
          {[0, 1, 2].map((i) => (
            <ellipse
              key={i}
              className="voice-ring"
              cx="100"
              cy="118"
              rx={81 - i * 24}
              ry={24 - i * 7}
              stroke="#fff9e1"
              strokeWidth="3"
              fill="none"
              style={{ animationDelay: 230 + i * 320 + "ms" }}
            />
          ))}
        </>
      )}
      {scene === "water" && (
        <image
          className="voice-drop"
          href="/assets/game/pieces/drop.webp"
          x="62"
          y="17"
          width="76"
          height="76"
        />
      )}
      {scene === "fish" && (
        <>
          <image
            className="voice-fish"
            href="/assets/game/pieces/yu.webp"
            x="18"
            y="19"
            width="137"
            height="137"
          />
          <Bubbles small paint={"url(#" + paint + ")"} />
        </>
      )}
      {scene === "wind" && (
        <>
          <image
            href="/assets/game/pieces/feng.webp"
            x="12"
            y="9"
            width="168"
            height="158"
          />
          {[
            [49, 51],
            [141, 44],
            [107, 132],
          ].map(([x, y], i) => (
            <image
              key={i}
              className="voice-leaf"
              href={
                i === 1
                  ? "/assets/game/pieces/ye-leaf.webp"
                  : "/assets/game/pieces/leaf.webp"
              }
              x={x - 23}
              y={y - 23}
              width="46"
              height="46"
              style={{ animationDelay: i * 120 + "ms" }}
            />
          ))}
        </>
      )}
      {scene === "bird" && (
        <image
          className="voice-bird"
          href="/assets/game/pieces/bird.webp"
          x="29"
          y="35"
          width="138"
          height="138"
        />
      )}
      {scene === "fire" && (
        <image
          className="voice-flame"
          href="/assets/game/pieces/fire.webp"
          x="35"
          y="21"
          width="130"
          height="130"
        />
      )}
      {[
        [26, 90],
        [152, 82],
        [66, 41],
        [172, 128],
        [122, 29],
        [35, 139],
      ].map(([x, y], i) => (
        <circle
          className="voice-spark"
          key={i}
          cx={x}
          cy={y}
          r={i % 2 ? 3 : 4}
          style={{ animationDelay: i * 115 + "ms" }}
        />
      ))}
    </svg>
  );
}
export function SoundScene({
  scene,
  celebrate,
}: {
  scene: Scene;
  celebrate: boolean;
}) {
  return (
    <div
      className={"voice-garden" + (celebrate ? " is-alive" : "")}
      aria-hidden="true"
    >
      <RabbitCompanion mood={celebrate ? "happy" : "idle"} />
      <SceneArt scene={scene} />
    </div>
  );
}
