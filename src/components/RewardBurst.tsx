import { Flower, Leaf, Sparkle } from "@phosphor-icons/react";
import "./RewardBurst.css";

const petals = [Sparkle, Leaf, Sparkle, Flower];

/** 只在奖励出现时挂载。用固定角度，避免进度更新时改变飞散轨迹。 */
export function RewardBurst() {
  return (
    <span className="reward-burst" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => {
        const Petal = petals[i % petals.length];
        return (
          <span key={i} style={{ transform: `rotate(${i * 30 + 12}deg)` }}>
            <Petal weight="fill" />
          </span>
        );
      })}
    </span>
  );
}
