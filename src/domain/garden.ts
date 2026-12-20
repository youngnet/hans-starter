import type { AppSnapshot } from "./storage";
import { learnedCount } from "./bookProgress";
import { trailProgress } from "./catalog";
import type { Cue } from "../media/audioEngine";

export const slots = { head: "头饰", neck: "颈饰", held: "手持" } as const;
export type Slot = keyof typeof slots;

// stop 使用全程连续站号。tile 是透明图集中的位置，按行从 0 开始。
export const accessories = [
  { id: "flower", name: "小花胸针", slot: "neck", stop: 2, tile: 5 },
  { id: "straw", name: "小草帽", slot: "head", stop: 5, tile: 0 },
  { id: "pinwheel", name: "小风车", slot: "held", stop: 8, tile: 13 },
  { id: "wreath", name: "小花环", slot: "head", stop: 12, tile: 1 },
  { id: "lens", name: "小放大镜", slot: "held", stop: 18, tile: 10 },
  { id: "bow", name: "蝴蝶结", slot: "neck", stop: 24, tile: 6 },
  { id: "beret", name: "画家贝雷帽", slot: "head", stop: 31, tile: 2 },
  { id: "bag", name: "星星书包", slot: "neck", stop: 38, tile: 9 },
  { id: "chef", name: "厨师帽", slot: "head", stop: 49, tile: 3 },
  { id: "scarf", name: "小红围巾", slot: "neck", stop: 60, tile: 7 },
  { id: "wand", name: "星星棒", slot: "held", stop: 69, tile: 11 },
  { id: "cape", name: "小黄雨衣", slot: "neck", stop: 78, tile: 8 },
  { id: "umbrella", name: "彩虹伞", slot: "held", stop: 87, tile: 12 },
  { id: "crown", name: "星月冠", slot: "head", stop: 98, tile: 4 },
] as const;
export type Accessory = (typeof accessories)[number];
export function wearVerb(a: Accessory) {
  if (a.slot === "held") return "拿起";
  if (a.id === "cape") return "穿上";
  if (a.id === "bag") return "背上";
  return "戴上";
}
export type AccessoryId = Accessory["id"];
export type Outfit = Partial<Record<Slot, AccessoryId>>;
export type Wardrobe = { unlocked: AccessoryId[]; equipped: Outfit };

export const landmarks = [
  {
    id: "flowers",
    name: "野花丛",
    count: 3,
    text: "一朵、两朵，小花全开啦！",
    cue: "bloom",
  },
  {
    id: "butterfly",
    name: "彩蝶",
    count: 9,
    text: "蝴蝶扇扇翅膀，去找花儿啦！",
    cue: "word",
  },
  {
    id: "mill",
    name: "小风车",
    count: 18,
    text: "呼——风车转起来啦！",
    cue: "wind",
  },
  {
    id: "pond",
    name: "锦鲤池",
    count: 30,
    text: "扑通！小鱼跳出水面啦！",
    cue: "water",
  },
  {
    id: "swing",
    name: "小秋千",
    count: 50,
    text: "荡呀荡，脚尖碰到云朵啦！",
    cue: "resume",
  },
  {
    id: "lantern",
    name: "树屋灯笼",
    count: 80,
    text: "暖暖的灯光，照亮回家的路。",
    cue: "next",
  },
  {
    id: "apple",
    name: "红苹果树",
    count: 120,
    text: "接住啦！一颗红苹果。",
    cue: "drop",
  },
  {
    id: "tea",
    name: "花间茶桌",
    count: 170,
    text: "热茶冒着白气，吹一吹吧。",
    cue: "tap",
  },
  {
    id: "birdhouse",
    name: "小鸟音乐屋",
    count: 230,
    text: "啾啾，听小鸟唱歌！",
    cue: "bird",
  },
  {
    id: "rainbow",
    name: "彩虹拱门",
    count: 300,
    text: "认识 300 个汉字，走过彩虹桥！",
    cue: "done",
  },
] as const satisfies readonly {
  id: string;
  name: string;
  count: number;
  text: string;
  cue: Cue;
}[];
export type Landmark = (typeof landmarks)[number];

export function unlockGarden(s: AppSnapshot): AppSnapshot {
  const { completed } = trailProgress(s.learning);
  const count = learnedCount(s.learning);
  const gifts = accessories.filter(
    (a) => a.stop <= completed && !s.wardrobe.unlocked.includes(a.id),
  );
  const decor = landmarks.filter(
    (d) => d.count <= count && !s.gardenDecor.includes(d.id),
  );
  if (!gifts.length && !decor.length) return s;
  return {
    ...s,
    wardrobe: {
      ...s.wardrobe,
      unlocked: [...s.wardrobe.unlocked, ...gifts.map((a) => a.id)],
    },
    gardenDecor: [...s.gardenDecor, ...decor.map((d) => d.id)],
  };
}

export function toggleAccessory(s: AppSnapshot, id: AccessoryId): AppSnapshot {
  const item = accessories.find((a) => a.id === id);
  if (!item || !s.wardrobe.unlocked.includes(id)) return s;
  const equipped = { ...s.wardrobe.equipped };
  if (equipped[item.slot] === id) delete equipped[item.slot];
  else equipped[item.slot] = id;
  return { ...s, wardrobe: { ...s.wardrobe, equipped } };
}
