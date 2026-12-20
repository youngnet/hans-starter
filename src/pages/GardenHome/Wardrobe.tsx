import { useState } from "react";
import { LockSimple, Check } from "@phosphor-icons/react";
import { Dialog } from "../../components/Dialog";
import {
  accessories,
  slots,
  wearVerb,
  type Accessory,
  type AccessoryId,
  type Slot,
  type Wardrobe,
} from "../../domain/garden";
import { GardenArt } from "../../media/GardenArt";
import { feedback } from "../../media/audioEngine";
import RabbitCompanion from "../../media/RabbitCompanion";
import "./wardrobe.css";

export function WardrobeDialog({
  wardrobe,
  completed,
  onWear,
  effects,
  onClose,
}: {
  wardrobe: Wardrobe;
  completed: number;
  onWear: (id: AccessoryId) => void;
  effects: boolean;
  onClose: () => void;
}) {
  const [slot, select] = useState<Slot>("head");
  const [trial, tryOn] = useState<Accessory>();
  const [last, setLast] = useState<Accessory>();
  const { equipped, unlocked } = wardrobe;
  const model = trial ? { ...equipped, [trial.slot]: trial.id } : equipped;
  const wearing = accessories.filter((a) => equipped[a.slot] === a.id);
  function choose(a: Accessory) {
    const owned = unlocked.includes(a.id);
    if (owned) onWear(a.id);
    tryOn(owned || trial === a ? undefined : a);
    setLast(owned ? a : undefined);
    feedback(owned ? "match" : "pick", effects);
  }
  return (
    <Dialog title="小兔衣橱" onClose={onClose} className="wardrobe-dialog">
      <div className="wardrobe-mirror">
        <span>
          {unlocked.length} / {accessories.length} 件
        </span>
        <RabbitCompanion preview={model} mood="idle" />
      </div>
      <div className="wardrobe-tip" role="status">
        {trial ? (
          <>
            {trial.name} · 试戴中，<b>再走 {trial.stop - completed} 站</b>
            就能带回家
          </>
        ) : last ? (
          last.name +
          (equipped[last.slot] === last.id ? " · 换好啦！" : " · 收好啦！")
        ) : wearing.length ? (
          wearing.map((a) => a.name).join(" · ")
        ) : (
          "选一件喜欢的，给小兔试试吧！"
        )}
      </div>
      <div className="wardrobe-tabs" role="group" aria-label="选择配饰">
        {(Object.keys(slots) as Slot[]).map((key) => (
          <button
            key={key}
            aria-pressed={key === slot}
            onClick={() => {
              select(key);
              tryOn(undefined);
              setLast(undefined);
            }}
          >
            {slots[key]}
          </button>
        ))}
      </div>
      <div className="wardrobe-shelf">
        {accessories
          .filter((a) => a.slot === slot)
          .map((a) => {
            const owned = unlocked.includes(a.id);
            const selected = model[slot] === a.id;
            return (
              <button
                key={a.id}
                aria-label={
                  (owned
                    ? selected
                      ? "收起"
                      : wearVerb(a)
                    : selected
                      ? "结束试戴"
                      : "试戴") + a.name
                }
                aria-pressed={selected}
                onClick={() => choose(a)}
              >
                <GardenArt tile={a.tile} />
                <strong>{a.name}</strong>
                {!owned ? (
                  <small>
                    <LockSimple weight="fill" />第 {a.stop} 站
                  </small>
                ) : selected ? (
                  <small>
                    <Check weight="bold" />
                    已穿戴
                  </small>
                ) : (
                  <small>{wearVerb(a)}</small>
                )}
              </button>
            );
          })}
      </div>
    </Dialog>
  );
}
