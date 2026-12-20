import type { CharacterData, ThemeData } from "../types";
import characterData from "./characters.json";

export const characters = characterData as CharacterData[];

const themeDetails: Omit<ThemeData, "characters">[] = [
  {
    id: "park",
    name: "去公园走走",
    subtitle: "看见自然里的汉字",
    description: "从日月山水到树林、河流和小桥，一起发现身边的自然。",
    color: "var(--theme-green)",
  },
  {
    id: "animals",
    name: "认识动物朋友",
    subtitle: "和可爱的动物打招呼",
    description: "看看身边和绘本里的动物，把名字和汉字连起来。",
    color: "var(--theme-gold)",
  },
  {
    id: "body",
    name: "照照小镜子",
    subtitle: "从自己身上找汉字",
    description: "照镜子、指一指、做动作，认识自己的身体。",
    color: "var(--theme-clay)",
  },
  {
    id: "family",
    name: "我爱我的家",
    subtitle: "认识家人，也认识朋友",
    description: "翻翻照片、聊聊家人和朋友，一起读熟悉的称呼。",
    color: "var(--theme-clay)",
  },
  {
    id: "numbers",
    name: "一起数一数",
    subtitle: "从一数到十",
    description: "数数手指、积木和水果，发现数字的汉字写法。",
    color: "var(--theme-gold)",
  },
  {
    id: "weather",
    name: "抬头看看天",
    subtitle: "看看天气，发现四季",
    description: "观察云和雨，认识春夏秋冬，说说早上和夜晚。",
    color: "var(--theme-green)",
  },
  {
    id: "food",
    name: "餐桌上的发现",
    subtitle: "认识每天见到的食物",
    description: "认认米面、蔬菜和水果，让汉字走进每天的饭桌。",
    color: "var(--theme-gold)",
  },
  {
    id: "home",
    name: "身边的小物件",
    subtitle: "家里家外找一找",
    description: "从衣服、文具到车船，认识家里和学校里的常见事物。",
    color: "var(--theme-green)",
  },
  {
    id: "actions",
    name: "动动小身体",
    subtitle: "一边做动作，一边认字",
    description: "走一走、坐一坐、听一听，用动作帮助理解汉字。",
    color: "var(--theme-clay)",
  },
  {
    id: "opposites",
    name: "比一比，认颜色",
    subtitle: "比较大小，找方向和颜色",
    description: "比较长短、快慢和轻重，找找位置，再认识身边的颜色。",
    color: "var(--theme-gold)",
  },
];

export const themes: ThemeData[] = themeDetails.map((theme) => ({
  ...theme,
  characters: characters.filter((c) => c.theme === theme.id).map((c) => c.id),
}));

// 图片评分只使用逐项核对的字，不因扩展主题自动纳入同图、近义或抽象字。
// 如“葡/萄”“玩/具”可以听音认读，但不能用相同图片区分答案。
const pictureLetters = new Set(
  Array.from("日月山水木花草石鸟鱼虫马牛羊狗猫兔鸡人口手目耳足面菜果瓜豆蛋肉茶门窗房床灯椅书车船" +
    "竹叶沙岛桥鸭鹅猪虎狮象熊猴鹿狼狐鼠蛇龟蛙虾蟹蜂蝶蚁梨桃橙莓饼饺薯萝麦笔纸袋球衣裤裙帽鞋袜杯勺筷伞钟表机盒镜"),
);
export const pictureCharacters = characters.filter((c) => pictureLetters.has(c.char));
