import type {
  Accessory,
  AccessoryId,
  Outfit,
  Slot,
  Wardrobe,
} from "../../domain/garden";
import type { RabbitMood } from "./rig";

const poses: RabbitMood[] = ["idle", "wave", "happy", "walk", "think", "pour"];

type Session = {
  slot: Slot;
  trials: Outfit;
  pose: RabbitMood;
  last?: Accessory;
};

export type WardrobeEvent =
  | { type: "select"; slot: Slot }
  | { type: "choose"; item: Accessory }
  | { type: "restore" }
  | { type: "pose" };

export const initialSession: Session = {
  slot: "head",
  trials: {},
  pose: "idle",
};

// 场景只保存临时搭配，真正的穿脱交给花园。切换姿势、还原或关闭都不会写入试戴品。
export function transitionWardrobe(
  session: Session,
  event: WardrobeEvent,
  wardrobe: Wardrobe,
): { session: Session; toggle?: AccessoryId } {
  switch (event.type) {
    case "select":
      return { session: { ...session, slot: event.slot, last: undefined } };
    case "restore":
      return { session: { ...session, trials: {}, last: undefined } };
    case "pose": {
      const pose = poses[(poses.indexOf(session.pose) + 1) % poses.length];
      return { session: { ...session, pose } };
    }
    case "choose": {
      const { slot, id } = event.item;
      if (slot !== session.slot) return { session };
      const trials = { ...session.trials };
      const owned = wardrobe.unlocked.includes(id);
      if (!owned && trials[slot] !== id) trials[slot] = id;
      else delete trials[slot];

      // 试戴时选回原装备只结束试戴，避免把它从存档里卸下。
      const restore = session.trials[slot] && wardrobe.equipped[slot] === id;
      return {
        session: { ...session, trials, last: owned ? event.item : undefined },
        toggle: owned && !restore ? id : undefined,
      };
    }
  }
}
