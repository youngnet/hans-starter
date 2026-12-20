import type { Accessory } from "../domain/garden";
import "./GardenArt.css";

// 衣橱与地标各自共用一张透明水彩图，位置从左上角按行排列。
export function GardenArt({
  tile,
  sheet = "wardrobe",
  className = "",
}: {
  tile: number;
  sheet?: "wardrobe" | "landmarks";
  className?: string;
}) {
  const columns = sheet === "wardrobe" ? 4 : 3;
  return (
    <span
      className={`garden-artwork ${sheet} ${className}`}
      aria-hidden="true"
      style={{
        backgroundPosition: `${((tile % columns) * 100) / (columns - 1)}% ${(Math.floor(tile / columns) * 100) / 3}%`,
      }}
    />
  );
}

export function AccessoryArt({ item }: { item: Accessory }) {
  return (
    <span
      className="wearable"
      data-accessory={item.id}
      data-slot={item.slot}
      aria-hidden="true"
    >
      <GardenArt tile={item.tile} />
    </span>
  );
}
