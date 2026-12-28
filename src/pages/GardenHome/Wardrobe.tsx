import { useState } from "react";
import { Check, CoatHanger, LockSimple } from "@phosphor-icons/react";
import { Dialog } from "../../components/Dialog";
import {
  accessories,
  slots,
  wearVerb,
  type AccessoryId,
  type Slot,
  type Wardrobe,
} from "../../domain/garden";
import {
  initialSession,
  transitionWardrobe,
  type WardrobeEvent,
} from "../../game/wardrobe/session";
import { GardenArt } from "../../media/GardenArt";
import { feedback } from "../../media/audioEngine";
import RabbitCompanion from "../../media/RabbitCompanion";
import "./wardrobe.css";

// 和花园里的衣帽架一样使用本地轮廓，首页无需提前加载活动页图标包。
function EmptySlot({ slot }: { slot: Slot }) {
  if (slot === "neck") return <CoatHanger weight="duotone" />;
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {slot === "head" ? (
        <path d="M3 9L10 15L16 4L22 15L29 9L24 26H8Z" />
      ) : (
        <path d="M3 25L19 9L23 13L7 29ZM14 14L18 18M7 4V10M4 7H10M25 20V27M21.5 23.5H28.5M26 3V7M24 5H28" />
      )}
    </svg>
  );
}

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
  const [session, setSession] = useState(() => {
    const latest = accessories.find((a) => a.id === wardrobe.unlocked.at(-1));
    return latest ? { ...initialSession, slot: latest.slot } : initialSession;
  });
  const { slot, trials, last, pose } = session;
  const { equipped, unlocked } = wardrobe;
  const model = { ...equipped, ...trials };
  const trial = accessories.find((a) => a.id === trials[slot]);
  const trying = Object.keys(trials).length > 0;
  const items = accessories.filter((a) => a.slot === slot);
  const wearing = accessories.filter((a) => model[a.slot] === a.id);

  function send(event: WardrobeEvent) {
    const next = transitionWardrobe(session, event, wardrobe);
    setSession(next.session);
    if (next.toggle) onWear(next.toggle);
    if (event.type !== "select")
      feedback(next.toggle ? "match" : "pick", effects);
  }

  return (
    <Dialog title="小兔衣橱" onClose={onClose} className="wardrobe-dialog">
      <div className="wardrobe-room">
        <div className="wardrobe-mirror">
          <div className="wardrobe-slots" role="group" aria-label="选择配饰">
            {(Object.keys(slots) as Slot[]).map((key) => {
              const worn = wearing.find((a) => a.slot === key);
              return (
                <button
                  key={key}
                  aria-label={slots[key]}
                  aria-description={
                    worn ? (trials[key] ? "试戴" : "已穿戴") + worn.name : "空"
                  }
                  aria-pressed={slot === key}
                  onClick={() => send({ type: "select", slot: key })}
                >
                  {worn ? (
                    <GardenArt tile={worn.tile} />
                  ) : (
                    <EmptySlot slot={key} />
                  )}
                  <span>{slots[key]}</span>
                  {worn && (
                    <i>{trials[key] ? "试" : <Check weight="bold" />}</i>
                  )}
                </button>
              );
            })}
          </div>
          <button
            className="wardrobe-model"
            data-pose={pose}
            aria-label="换个动作"
            onClick={() => send({ type: "pose" })}
          >
            <span className="wardrobe-plinth" />
            <span
              className="wardrobe-look"
              key={wearing.map((a) => a.id).join("-")}
            >
              <RabbitCompanion key={pose} mood={pose} preview={model} />
              {wearing.length > 0 && (
                <span className="wardrobe-glints" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <svg key={i} viewBox="0 0 32 32" fill="currentColor">
                      <path d="M16 0Q18 14 32 16Q18 18 16 32Q14 18 0 16Q14 14 16 0" />
                    </svg>
                  ))}
                </span>
              )}
            </span>
            <span className="wardrobe-pose">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 10A9 9 0 0 1 19 7L21 10M21 5V10H16M21 14A9 9 0 0 1 5 17L3 14M3 19V14H8" />
              </svg>
              换动作
            </span>
          </button>
        </div>
        <div className="wardrobe-inventory">
          <div className="wardrobe-category">
            <CoatHanger size={24} weight="bold" aria-hidden="true" />
            <h3>{slots[slot]}</h3>
            <span>
              已收集 <b>{unlocked.length}</b> / {accessories.length}
            </span>
          </div>
          <div className="wardrobe-shelf" data-slot={slot}>
            {items.map((a) => {
              const owned = unlocked.includes(a.id);
              const selected = model[slot] === a.id;
              const action = owned
                ? selected
                  ? "收起"
                  : wearVerb(a)
                : selected
                  ? "结束试戴"
                  : "试戴";
              return (
                <button
                  key={a.id}
                  aria-label={action + a.name}
                  aria-pressed={selected}
                  onClick={() => send({ type: "choose", item: a })}
                >
                  <GardenArt tile={a.tile} />
                  <strong>{a.name}</strong>
                  <small>
                    {selected ? (
                      <>
                        {owned ? (
                          <Check weight="bold" />
                        ) : (
                          <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            aria-hidden="true"
                          >
                            <ellipse cx="11" cy="9" rx="7" ry="8" />
                            <path d="m9 9 3-3m-1 6 3-3m-4 8v5h3v-5" />
                          </svg>
                        )}
                        {owned ? "已穿戴" : "试戴中"}
                      </>
                    ) : owned ? (
                      wearVerb(a)
                    ) : (
                      <>
                        <LockSimple weight="fill" />第 {a.stop} 站
                      </>
                    )}
                  </small>
                </button>
              );
            })}
          </div>
          <div className="wardrobe-tip">
            <span role="status">
              {trial ? (
                <>
                  {trial.name} · 试戴中，<b>再走 {trial.stop - completed} 站</b>
                </>
              ) : last ? (
                last.name +
                (equipped[last.slot] === last.id
                  ? " · 换好啦！"
                  : " · 收好啦！")
              ) : trying ? (
                "试戴的配饰只在衣橱里显示"
              ) : wearing.length ? (
                wearing.map((a) => a.name).join(" · ")
              ) : (
                "选一件喜欢的，给小兔试试吧！"
              )}
            </span>
            {trying && (
              <button
                aria-label="结束全部试戴"
                onClick={() => send({ type: "restore" })}
              >
                结束试戴
              </button>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
