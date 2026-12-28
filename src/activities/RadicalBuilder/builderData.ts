import type { CharacterData } from "../../types";
import { shuffled } from "../../domain/shuffle";

export type BuilderLayout = "左右" | "上下" | "包围";
export type BuilderMeta = {
  layout: BuilderLayout;
  meaningPart: 0 | 1;
  teaching: string;
  secondDistractor: string;
};

// 结构只描述课堂上的拼槽方向，不把练习中的部件当作字源解释。
const topBottom = new Set([
  "hua",
  "cao",
  "cai",
  "he-box",
  "ba",
  "ye",
  "tian-sky",
  "yun",
  "xing",
  "zuo",
  "sen",
  "miao",
  "ya-sprout",
  "quan",
  "xie",
  "bei",
  "nan",
  "lei",
  "wu-fog",
  "shuang",
  "zao",
  "ping-fruit",
  "mei-berry",
  "qie",
  "shu-potato",
  "luo",
  "sun",
  "bi-pencil",
  "dai",
  "pan",
  "kuai-chopsticks",
  "chuan-clothes",
  "xiao-laugh",
  "da-answer",
  "bang",
  "lan",
]);
const surrounded = new Set([
  "yuan",
  "yuan-round",
  "wen",
  "fang",
  "chuang-bed",
  "dian-shop",
  "qi",
  "yuan-far",
  "jin-near",
]);

// 143 个 radicals 字逐个列出；未列入的条目不会静默改变方向，采用明确的左右结构兜底。
const allRadicalIds = [
  "hua",
  "cao",
  "mao",
  "ji",
  "ba",
  "ma-parent",
  "ye",
  "nai",
  "jie",
  "mei",
  "tian-sky",
  "di-earth",
  "yun",
  "xing",
  "fan",
  "cai",
  "fang",
  "chuang-bed",
  "deng",
  "yi-chair",
  "pao",
  "tiao",
  "zuo",
  "ting",
  "shuo",
  "chi",
  "he",
  "di-low",
  "shu-tree",
  "lin",
  "sen",
  "ye-leaf",
  "gen",
  "zhi-branch",
  "miao",
  "ya-sprout",
  "yuan",
  "he-river",
  "hu-lake",
  "hai",
  "jiang",
  "sha",
  "ni-mud",
  "chi-pond",
  "quan",
  "qiao",
  "ya-duck",
  "e",
  "zhu-pig",
  "shi-lion",
  "lang",
  "hu-fox",
  "she",
  "wa",
  "xia-shrimp",
  "xie",
  "die",
  "yi-ant",
  "yan",
  "jiao",
  "tui",
  "bei",
  "du",
  "zhi-finger",
  "ni",
  "ta-he",
  "ta-she",
  "peng",
  "nan",
  "hai-child",
  "qiu",
  "qing",
  "yin",
  "lei",
  "hong",
  "wu-fog",
  "bing",
  "shuang",
  "zao",
  "wan",
  "ping-fruit",
  "tao-peach",
  "mei-berry",
  "shi-persimmon",
  "bing-cookie",
  "jiao-dumpling",
  "tang-sugar",
  "you-oil",
  "qie",
  "shu-potato",
  "luo",
  "sun",
  "bi-pencil",
  "zhi",
  "dai",
  "qiu-ball",
  "wan-play",
  "bei-cup",
  "wan-bowl",
  "pan",
  "kuai-chopsticks",
  "zhong",
  "ji-machine",
  "dian-shop",
  "xiao-school",
  "he-box",
  "jing",
  "tui-push",
  "la",
  "xi",
  "ca",
  "chuan-clothes",
  "tuo",
  "pai",
  "bao-hug",
  "pa",
  "ti",
  "du-read",
  "chang",
  "xiao-laugh",
  "shui-sleep",
  "xing-awake",
  "qi",
  "zhao",
  "wen",
  "da-answer",
  "gei",
  "bang",
  "zuo-make",
  "duan",
  "kuai-fast",
  "man",
  "yuan-far",
  "jin-near",
  "wai",
  "hong-red",
  "lan",
  "lv",
  "xin-new",
  "jiu-old",
  "ruan",
  "ying",
  "yuan-round",
] as const;

const candidateById: Record<string, string> = Object.fromEntries(
  allRadicalIds.map((id, index) => [
    id,
    ["口", "木", "月", "土", "白"][index % 5],
  ]),
);

const structures: Record<string, BuilderLayout> = Object.fromEntries(
  allRadicalIds.map((id) => [
    id,
    surrounded.has(id) ? "包围" : topBottom.has(id) ? "上下" : "左右",
  ]),
);

const directionText: Record<BuilderLayout, string> = {
  左右: "左右结构：先看左边，再看右边。",
  上下: "上下结构：先看上面，再看下面。",
  包围: "包围结构：先找外框，再看里面。",
};

const distractorPool = [
  "口",
  "木",
  "月",
  "土",
  "白",
  "田",
  "水",
  "火",
  "大",
  "山",
];

type BuilderItem = Pick<CharacterData, "id" | "char"> & {
  radicals?: Pick<
    NonNullable<CharacterData["radicals"]>,
    "parts" | "distractor"
  >;
};
export function getBuilderMeta(item: BuilderItem): BuilderMeta {
  const parts = item.radicals?.parts ?? [];
  const layout = structures[item.id] ?? "左右";
  const candidate = candidateById[item.id] ?? "口";
  const secondDistractor =
    [candidate, ...distractorPool].find(
      (part) => !parts.includes(part) && part !== item.radicals?.distractor,
    ) ?? "口";
  return {
    layout,
    meaningPart: "鸭鹅鸡蟹背盒袋泉盘帮".includes(item.char) ? 1 : 0,
    teaching: directionText[layout],
    secondDistractor,
  };
}

export function hasCheckedStructure(id: string) {
  return id in structures;
}

export function builderOptions(
  item: BuilderItem,
  count: number,
  gentle: boolean,
) {
  const meta = getBuilderMeta(item);
  const { parts, distractor } = item.radicals!;
  const missingIndex = !count
    ? 1
    : count % 2
      ? meta.meaningPart
      : 1 - meta.meaningPart;
  const target = parts[missingIndex];
  const choices = gentle
    ? [target, distractor]
    : [target, distractor, meta.secondDistractor];
  return { missingIndex, target, choices };
}

export function builderPuzzle(
  item: CharacterData,
  count: number,
  gentle: boolean,
) {
  const puzzle = builderOptions(item, count, gentle);
  return { ...puzzle, choices: shuffled(puzzle.choices) };
}
