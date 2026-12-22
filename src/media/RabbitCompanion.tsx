import { createContext, useContext, useEffect, useState } from "react";
import type { Outfit } from "../domain/garden";
import { RabbitDoll } from "../game/wardrobe/RabbitDoll";
import { fits, type RabbitMood } from "../game/wardrobe/rig";
import "./RabbitCompanion.css";

export type { RabbitMood } from "../game/wardrobe/rig";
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
  const [col, row] = fits[mood].frame;
  return (
    <div
      className={"rabbit-companion " + className}
      data-mood={mood}
      data-paused={paused}
      data-reduced-motion={systemReduced || reducedMotion}
      aria-hidden="true"
    >
      <span className="rabbit-pose" data-bone="body">
        <span className="rabbit-frame" style={{ clipPath: fits[mood].torso }}>
          <img
            src="/assets/garden/rabbit.webp"
            alt=""
            draggable={false}
            style={{ left: -100 * col + "%", top: -100 * row + "%" }}
          />
        </span>
        <RabbitDoll mood={mood} outfit={outfit} />
      </span>
    </div>
  );
}
