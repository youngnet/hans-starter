export type MagicRecipe = {
  result: string;
  parts: readonly [string, string];
  story: string;
  /** 开局配方不需要学习进度，后面的配方随已学字逐步出现。 */
  unlockAt: number;
};

export const recipes: readonly MagicRecipe[] = [
  { result: "林", parts: ["木", "木"], story: "两棵树，变成树林", unlockAt: 0 },
  {
    result: "明",
    parts: ["日", "月"],
    story: "太阳和月亮，都在发光",
    unlockAt: 0,
  },
  {
    result: "休",
    parts: ["人", "木"],
    story: "人靠着树，休息一会儿",
    unlockAt: 2,
  },
  {
    result: "鸣",
    parts: ["口", "鸟"],
    story: "小鸟张嘴，唱出好听的歌",
    unlockAt: 3,
  },
  {
    result: "森",
    parts: ["木", "林"],
    story: "一片树林，长成大森林",
    unlockAt: 4,
  },
  {
    result: "看",
    parts: ["手", "目"],
    story: "手放在眼睛上，认真看一看",
    unlockAt: 5,
  },
  {
    result: "李",
    parts: ["木", "子"],
    story: "木在上，子在下，树上结李子",
    unlockAt: 6,
  },
  {
    result: "吐",
    parts: ["口", "土"],
    story: "口在左，土在右，小鱼吐泡泡",
    unlockAt: 7,
  },
  {
    result: "好",
    parts: ["女", "子"],
    story: "女在左，子在右，好朋友手拉手",
    unlockAt: 8,
  },
];

export const discoveryChars: readonly string[] = recipes.map(
  (recipe) => recipe.result,
);

export function availableRecipes(learnedCount: number) {
  return recipes.filter((recipe) => recipe.unlockAt <= learnedCount);
}

export function recipeFor(parts: readonly string[]) {
  if (parts.length !== 2) return undefined;
  return recipes.find(
    (recipe) =>
      (recipe.parts[0] === parts[0] && recipe.parts[1] === parts[1]) ||
      (recipe.parts[0] === parts[1] && recipe.parts[1] === parts[0]),
  );
}
