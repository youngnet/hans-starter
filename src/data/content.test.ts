import { describe, expect, it } from "vitest";
import { characters, pictureCharacters, themes } from "./content";

describe("基础 300 字课程", () => {
  it("每个字都有含目标字的词句，以及独立的表达问题、字形观察和亲子活动", () => {
    for (const c of characters) {
      expect(c.words, c.id).toBeDefined();
      expect(c.words.length, c.id).toBeGreaterThanOrEqual(2);
      expect(c.words.length, c.id).toBeLessThanOrEqual(3);
      expect(new Set(c.words).size, c.id).toBe(c.words.length);
      for (const word of c.words) expect(word, c.id).toContain(c.char);
      expect([...c.sentence].filter((ch) => ch === c.char), c.id).toHaveLength(1);
      for (const text of [c.question, c.shapeHint, c.parentTip]) {
        expect(text.trim().length, c.id).toBeGreaterThan(5);
      }
    }
  });
  it("包含 300 个不同汉字与稳定且不重复的标识", () => {
    expect(characters).toHaveLength(300);
    expect(new Set(characters.map((c) => c.char)).size).toBe(300);
    expect(new Set(characters.map((c) => c.id)).size).toBe(300);
    for (const c of characters) {
      expect(c.id).toMatch(/^[a-z]+(?:-[a-z]+)?$/);
      expect([...c.char]).toHaveLength(1);
      expect(c.word).toContain(c.char);
      for (const value of [c.pinyin, c.meaning, c.parentTip, c.emoji])
        expect(value.trim().length).toBeGreaterThan(0);
    }
  });
  it("每个字恰好属于一个生活主题，数字保持一到十", () => {
    expect(themes).toHaveLength(10);
    const ids = themes.flatMap((t) => t.characters);
    expect(new Set(ids).size).toBe(300);
    expect(ids).toHaveLength(300);
    expect(characters.filter((c) => c.theme === "numbers").map((c) => c.char).join(""))
      .toBe("一二三四五六七八九十");
    for (const theme of themes) {
      expect(theme.characters.length).toBeGreaterThanOrEqual(10);
      expect(
        characters.filter((c) => c.theme === theme.id).map((c) => c.id),
      ).toEqual(theme.characters);
    }
  });
  it("原有字的 ID 不变，旧学习记录仍可关联", () => {
    const previous = Object.fromEntries(
      "ri=日 yue=月 shan=山 shui=水 mu=木 hua=花 cao=草 shi=石 tian-field=田 tu-soil=土 niao=鸟 yu=鱼 chong=虫 ma=马 niu=牛 yang=羊 gou=狗 mao=猫 tu-rabbit=兔 ji=鸡 ren=人 kou=口 shou=手 mu-eye=目 er=耳 zu=足 tou=头 lian=脸 ya=牙 xin=心 ba=爸 ma-parent=妈 ye=爷 nai=奶 ge=哥 jie=姐 di=弟 mei=妹 zi-child=子 nv=女 yi=一 er-two=二 san=三 si=四 wu=五 liu=六 qi-seven=七 ba-number=八 jiu=九 shi-ten=十 tian-sky=天 di-earth=地 feng=风 yu-rain=雨 yun=云 xue=雪 xing=星 guang=光 huo=火 qi-air=气 mi=米 mian=面 fan=饭 cai=菜 guo=果 gua=瓜 dou=豆 dan=蛋 rou=肉 cha=茶 men=门 chuang=窗 fang=房 chuang-bed=床 deng=灯 zhuo=桌 yi-chair=椅 shu=书 che=车 chuan=船 zou=走 pao=跑 tiao=跳 zuo=坐 li=立 kan=看 ting=听 shuo=说 chi=吃 he=喝 da=大 xiao=小 shang=上 xia=下 zuo-left=左 you=右 duo=多 shao=少 gao=高 di-low=低".split(" ").map((pair) => pair.split("=")),
    );
    for (const [id, char] of Object.entries(previous))
      expect(characters.find((c) => c.id === id)?.char).toBe(char);
  });
  it("配对题库图示不重复，含糊图片不进入评分", () => {
    expect(new Set(pictureCharacters.map((c) => c.emoji)).size).toBe(
      pictureCharacters.length,
    );
    expect(
      pictureCharacters.some((c) =>
        ["田", "土", "米", "饭", "桌", "葡", "萄", "朋", "友", "枝", "根", "里", "外"].includes(c.char),
      ),
    ).toBe(false);
    expect(pictureCharacters.some((c) => c.char === "象")).toBe(true);
    expect(pictureCharacters.some((c) => c.char === "伞")).toBe(true);
  });
});
