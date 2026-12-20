import {
  Star,
  BookOpen,
  Stack,
  FlowerLotus,
  PencilLine,
  Tree,
  Leaf,
  ArrowCounterClockwise,
  Binoculars,
  Ear,
  Flower,
  Heart,
  Plant,
  PuzzlePiece,
} from "@phosphor-icons/react";
import type { BadgeId } from "../types";

export function badgeShape(id: BadgeId) {
  if (id.startsWith("chapter-")) return "star";
  if (id.startsWith("theme-")) return "foil";
  if (id.startsWith("words-")) return "leaf";
  return "shield";
}

export const badgeDefinitions = {
  learn: {
    title: "小小探索家",
    message: "认真看、勇敢试，你和汉字又近了一点。",
    label: "好奇的你",
    reason: "完成一轮看图认字。",
    icon: Plant,
  },
  listen: {
    title: "专心小耳朵",
    message: "仔细找一找，你发现了汉字朋友。",
    label: "专注的你",
    reason: "完成一轮听音找字，也可以和家人一起读。",
    icon: Ear,
  },
  pair: {
    title: "配对小能手",
    message: "看看字，找找图，你帮好朋友们相遇啦。",
    label: "用心的你",
    reason: "完成一轮字图配对。",
    icon: PuzzlePiece,
  },
  scene: {
    title: "发现小达人",
    message: "认真找一找，藏在图画里的汉字被你发现啦。",
    label: "细心的你",
    reason: "完成一轮场景探险。",
    icon: Binoculars,
  },
  listening: {
    title: "听读小花",
    message: "愿意点开声音，就是一次好奇的探索。",
    label: "爱听的你",
    reason: "主动播放一次汉字读音、图画讲解或词句音频。",
    icon: Flower,
  },
  trying: {
    title: "勇敢尝试",
    message: "不确定也没关系，你愿意再试一试。",
    label: "勇敢的你",
    reason: "答错后再尝试一次，不用答对也值得鼓励。",
    icon: Heart,
  },
  revisit: {
    title: "老友重逢",
    message: "再看看熟悉的字，和老朋友打个招呼。",
    label: "温暖的你",
    reason: "在新一轮里再次读或练习以前接触过的字。",
    icon: ArrowCounterClockwise,
  },
  writer: {
    title: "萤火虫画家",
    reason: "描完一个字。",
    label: "小能手",
    message: "和小兔一起，为自己拍拍手吧！",
    icon: PencilLine,
  },
  builder: {
    title: "拼字工匠",
    reason: "拼好一个合体字。",
    label: "小能手",
    message: "和小兔一起，为自己拍拍手吧！",
    icon: Stack,
  },
  twins: {
    title: "双胞胎侦探",
    reason: "一起看完一对易混字。",
    label: "小能手",
    message: "和小兔一起，为自己拍拍手吧！",
    icon: Binoculars,
  },
  reader: {
    title: "故事读者",
    reason: "读完一本绘本。",
    label: "小能手",
    message: "和小兔一起，为自己拍拍手吧！",
    icon: BookOpen,
  },
  "words-10": {
    title: "10 字树叶章",
    reason: "在练习中完成 10 个不同的字。",
    label: "发芽啦",
    message: "这一颗颗种子，长成了你的花园。",
    icon: Leaf,
  },
  "words-100": {
    title: "100 字树叶章",
    reason: "在练习中完成 100 个不同的字。",
    label: "发芽啦",
    message: "这一颗颗种子，长成了你的花园。",
    icon: Leaf,
  },
  "words-300": {
    title: "300 字树叶章",
    reason: "在练习中完成 300 个不同的字。",
    label: "发芽啦",
    message: "这一颗颗种子，长成了你的花园。",
    icon: Leaf,
  },
  "chapter-1": {
    title: "山水使者",
    reason: "练过第 1 章的每一个字。",
    label: "星月章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: Star,
  },
  "chapter-2": {
    title: "字根法师",
    reason: "练过第 2 章的每一个字。",
    label: "星月章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: Star,
  },
  "chapter-3": {
    title: "小镇向导",
    reason: "练过第 3 章的每一个字。",
    label: "星月章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: Star,
  },
  "chapter-4": {
    title: "四季观星家",
    reason: "练过第 4 章的每一个字。",
    label: "星月章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: Star,
  },
  "theme-park": {
    title: "公园寻宝",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: Tree,
  },
  "theme-animals": {
    title: "动物伙伴",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
  "theme-body": {
    title: "小小镜子",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
  "theme-family": {
    title: "温暖一家",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
  "theme-numbers": {
    title: "数字先锋",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
  "theme-weather": {
    title: "四季小观察员",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
  "theme-food": {
    title: "餐桌奇遇",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
  "theme-home": {
    title: "居家好帮手",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
  "theme-actions": {
    title: "运动健将",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
  "theme-opposites": {
    title: "颜色魔法师",
    reason: "完成主题中 25%、60%、全部汉字，依次收集铜、银、金章。",
    label: "主题章",
    message: "这一颗颗种子，长成了你的花园。",
    icon: FlowerLotus,
  },
} satisfies Record<
  BadgeId,
  {
    title: string;
    message: string;
    label: string;
    reason: string;
    icon: typeof Plant;
  }
>;
