import { createContext, useContext, useEffect, useState } from "react";
import { accessories, type Outfit } from "../domain/garden";
import { AccessoryArt } from "./GardenArt";
import "./RabbitCompanion.css";

const poses = {
  idle: [0, 0],
  walk: [1, 0],
  happy: [2, 0],
  think: [0, 1],
  pour: [1, 1],
  wave: [2, 1],
};
export type RabbitMood = keyof typeof poses;
export const RabbitOutfit = createContext<Outfit>({});
export interface RabbitCompanionProps {
  mood?: RabbitMood;
  preview?: Outfit;
  className?: string;
  paused?: boolean;
  reducedMotion?: boolean;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(!!media?.matches);
    media?.addEventListener?.("change", update);
    return () => media?.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

export default function RabbitCompanion({
  mood = "idle",
  preview,
  className = "",
  paused = false,
  reducedMotion = false,
}: RabbitCompanionProps) {
  const equipped = useContext(RabbitOutfit);
  const outfit = preview ?? equipped;
  const systemReduced = usePrefersReducedMotion();
  const [col, row] = poses[mood];
  return (
    <div
      className={"rabbit-companion " + className}
      data-mood={mood}
      data-paused={paused}
      data-reduced-motion={systemReduced || reducedMotion}
      aria-hidden="true"
    >
      <span className="rabbit-pose">
        <span className="rabbit-frame">
          <img
            src="/assets/garden/rabbit.webp"
            alt=""
            draggable={false}
            style={{ left: -100 * col + "%", top: -100 * row + "%" }}
          />
        </span>
        {accessories
          .filter((item) => outfit[item.slot] === item.id)
          .map((item) => (
            <AccessoryArt item={item} key={item.id} />
          ))}
      </span>
    </div>
  );
}
