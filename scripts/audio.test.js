import { expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import characters from "../src/data/characters.json";
import readings from "../src/data/readings.json";
import guides from "../src/data/guides.json";
import rhymes from "../src/data/rhymes.json";

const rhymeLines = rhymes.flatMap(({ id, lines }) =>
  lines.map((text, i) => ({ key: `rhymes/${id}-${i}`, text })),
);
it("十个主题各有一首四句童谣", () => {
  expect(rhymes.map((r) => r.id).sort()).toEqual(
    [...new Set(characters.map((c) => c.theme))].sort(),
  );
  expect(rhymeLines).toHaveLength(40);
  for (const rhyme of rhymes) expect(rhyme.lines).toHaveLength(4);
});

const books = existsSync("src/data/books.json")
  ? JSON.parse(readFileSync("src/data/books.json", "utf8"))
  : [];
const isHanzi = (character) => {
  const codepoint = character.codePointAt(0);
  return (
    character === "〇" ||
    (codepoint >= 0x3400 && codepoint <= 0x4dbf) ||
    (codepoint >= 0x4e00 && codepoint <= 0x9fff) ||
    (codepoint >= 0xf900 && codepoint <= 0xfaff) ||
    (codepoint >= 0x20000 && codepoint <= 0x323af)
  );
};
const bookPages = books.flatMap((book) =>
  book.pages.map((page, index) => ({ book, page, index })),
);
const bookCharacters = [
  ...new Set(
    bookPages.flatMap(({ page }) => Array.from(page.text).filter(isHanzi)),
  ),
];

const contextualCharacters = new Set([
  "发",
  "背",
  "长",
  "重",
  "给",
  "扫",
  "茄",
  "校",
]);
const digest = (value) => createHash("sha256").update(value).digest("hex");
it("听音和重试引导仅在发布时收短尾部静音", () => {
  const { clips } = JSON.parse(
    readFileSync("public/audio/manifest.json", "utf8"),
  );
  for (const id of ["listen", "retry"]) {
    const clip = clips[`guides/${id}.m4a`];
    expect(clip.trimEndMs).toBeGreaterThan(600);
    expect(clip.trimEndMs).toBeLessThan(800);
    expect(clip.duration).toBeCloseTo(id === "listen" ? 3.14 : 2.09, 1);
  }
});
const spokenIntro = (item) =>
  contextualCharacters.has(item.char)
    ? `${item.word}。`
    : `${item.char}。${item.word}。`;
const pythonFingerprint = (profile, text) => {
  const values = { ...profile, text };
  return digest(
    `{${Object.keys(values)
      .sort()
      .map((key) => `${JSON.stringify(key)}: ${JSON.stringify(values[key])}`)
      .join(", ")}}`,
  );
};

it("300 个字都有非空的 M4A 音频，源 WAV 保留在 source 目录", () => {
  expect(characters).toHaveLength(300);
  for (const character of characters) {
    const bytes = readFileSync(`public/audio/${character.id}.m4a`);
    expect(bytes.subarray(4, 8).toString()).toBe("ftyp");
    expect(bytes.length).toBeGreaterThan(1000);
    const source = readFileSync(`assets/source/audio/${character.id}.wav`);
    expect(source.subarray(0, 4).toString()).toBe("RIFF");
    expect(source.subarray(8, 12).toString()).toBe("WAVE");
  }
});

it("所有网站音频均来自已完成的 Edge-TTS 批次，文件与清单一致", () => {
  const manifest = JSON.parse(
    readFileSync("public/audio/manifest.json", "utf8"),
  );
  expect(manifest.provider).toBe("edge-tts");
  expect(manifest.format).toBe("m4a");
  expect(manifest.codec).toBe("aac");
  expect(manifest.bitrate).toBe(36000);
  expect(manifest.revision).toMatch(/^[a-f0-9]{16}$/);
  expect(
    JSON.parse(readFileSync("src/data/audio-revision.json", "utf8")),
  ).toEqual({ format: manifest.format, revision: manifest.revision });
  const files = [
    ...characters.map((c) => `${c.id}.m4a`),
    ...characters.map((c) => `stories/${c.id}.m4a`),
    ...characters.map((c) => `sentences/${c.id}.m4a`),
    ...Object.keys(readings).map((id) => `readings/${id}.m4a`),
    ...Object.keys(guides).map((id) => `guides/${id}.m4a`),
    ...rhymeLines.map(({ key }) => key + ".m4a"),
    ...bookPages.map(({ book, index }) => `books/${book.id}-${index}.m4a`),
    ...bookCharacters.map(
      (character) => `letters/${character.codePointAt(0)}.m4a`,
    ),
  ];
  expect(Object.keys(manifest.clips).sort()).toEqual(files.sort());
  for (const file of files) {
    const hash = createHash("sha256")
      .update(readFileSync(`public/audio/${file}`))
      .digest("hex");
    expect(manifest.clips[file].sha256).toBe(hash);
  }
  expect(existsSync("public/audio/ri.wav")).toBe(false);
});

it("所有图画讲解和操作提示都有完整非空的 M4A 容器", () => {
  const files = [
    ...characters.map((c) => `public/audio/stories/${c.id}.m4a`),
    ...characters.map((c) => `public/audio/sentences/${c.id}.m4a`),
    ...Object.keys(guides).map((id) => `public/audio/guides/${id}.m4a`),
    ...rhymeLines.map(({ key }) => "public/audio/" + key + ".m4a"),
    ...bookPages.map(
      ({ book, index }) => `public/audio/books/${book.id}-${index}.m4a`,
    ),
    ...bookCharacters.map(
      (character) => `public/audio/letters/${character.codePointAt(0)}.m4a`,
    ),
  ];
  for (const file of files) {
    const bytes = readFileSync(file);
    expect(bytes.subarray(4, 8).toString()).toBe("ftyp");
    expect(bytes.length).toBeGreaterThan(1000);
  }
});

it("发布清单只列出压缩资源，源清单仍完整保留 WAV 校验信息", () => {
  const published = JSON.parse(
    readFileSync("public/audio/manifest.json", "utf8"),
  );
  const source = JSON.parse(
    readFileSync("assets/source/audio/manifest.json", "utf8"),
  );
  const originalSource = JSON.parse(
    readFileSync("assets/source/audio/manifest.wav.json", "utf8"),
  );
  expect(
    Object.keys(published.clips).every((file) => file.endsWith(".m4a")),
  ).toBe(true);
  expect(Object.keys(source.clips).every((file) => file.endsWith(".wav"))).toBe(
    true,
  );
  expect(Object.keys(published.clips).length).toBe(
    Object.keys(source.clips).filter((name) => !name.startsWith("words/"))
      .length,
  );
  expect(
    Object.keys(originalSource.clips).every((file) => file.endsWith(".wav")),
  ).toBe(true);
  for (const [name, entry] of Object.entries(source.clips)) {
    if (name.startsWith("words/")) {
      expect(existsSync("public/audio/" + name.replace(/\.wav$/, ".m4a"))).toBe(
        false,
      );
      continue;
    }
    const compressed = published.clips[name.replace(/\.wav$/, ".m4a")];
    expect(compressed.fingerprint).toBe(entry.fingerprint);
    expect(compressed.sourceSha256).toBe(entry.sha256);
  }
});

it("源清单文本指纹与当前课程文案一致，文案变化不会沿用旧声音", () => {
  const source = JSON.parse(
    readFileSync("assets/source/audio/manifest.json", "utf8"),
  );
  const profile = {
    provider: source.provider,
    generatorVersion: source.generatorVersion,
    voice: source.voice,
    rate: source.rate,
  };
  const expected = new Map();
  for (const item of characters) {
    expected.set(`${item.id}.wav`, spokenIntro(item));
    expected.set(
      `stories/${item.id}.wav`,
      `${spokenIntro(item)}${item.meaning}`,
    );
    if (item.words)
      expected.set(`words/${item.id}.wav`, `${item.words.join("。")}。`);
    if (item.sentence)
      expected.set(
        `sentences/${item.id}.wav`,
        `${item.sentence}${item.question}`,
      );
  }
  for (const [id, text] of Object.entries(guides))
    expected.set(`guides/${id}.wav`, text);
  for (const { book, page, index } of bookPages)
    expected.set(`books/${book.id}-${index}.wav`, page.text);
  for (const character of bookCharacters)
    expected.set(`letters/${character.codePointAt(0)}.wav`, `${character}。`);
  for (const { key, text } of rhymeLines) expected.set(key + ".wav", text);
  for (const [name, text] of expected) {
    const role =
      name.startsWith("guides/") || /^rhymes\/.*-[02]\.wav$/.test(name)
        ? "rabbit"
        : "narrator";
    const voice =
      role === "rabbit" ? "zh-CN-XiaoyiNeural" : "zh-CN-XiaoxiaoNeural";
    const rate = role === "rabbit" ? "-5%" : "-10%";
    expect(source.clips[name]).toMatchObject({ role, voice, rate });
    expect(source.clips[name].fingerprint).toBe(
      pythonFingerprint({ ...profile, role, voice, rate }, text),
    );
  }
});

it("每个点读词都能找到对应的独立切片、原声和当前版本", () => {
  const published = JSON.parse(
    readFileSync("public/audio/manifest.json", "utf8"),
  );
  const slices = JSON.parse(
    readFileSync("public/audio/word-slices-manifest.json", "utf8"),
  );
  const source = JSON.parse(
    readFileSync("assets/source/audio/manifest.json", "utf8"),
  );
  expect(slices.bitrate).toBe(published.bitrate);
  expect(slices.audioRevision).toBe(published.revision);
  expect(Object.keys(slices.clips)).toHaveLength(806);
  for (const c of characters)
    c.words.forEach((word, index) => {
      const file = "words/" + c.id + "-" + index + ".m4a";
      const audio = readFileSync("public/audio/" + file);
      expect(slices.clips[file]).toMatchObject({
        word,
        index,
        sha256: digest(audio),
        sourceSha256: source.clips["words/" + c.id + ".wav"].sha256,
      });
      expect(audio.subarray(4, 8).toString()).toBe("ftyp");
      expect(slices.clips[file].duration).toBeGreaterThan(0.15);
    });
});
it("全部例句的词边界与本批源文件一致，时间单调并在音频范围内", () => {
  const data = JSON.parse(
    readFileSync("assets/source/audio-timings.json", "utf8"),
  );
  const source = JSON.parse(
    readFileSync("assets/source/audio/manifest.json", "utf8"),
  );
  const published = JSON.parse(
    readFileSync("public/audio/manifest.json", "utf8"),
  );
  for (const c of characters) {
    const id = "sentences/" + c.id;
    const list = data[id];
    expect(list?.length, id).toBeGreaterThan(0);
    expect(list).toEqual(source.clips[id + ".wav"].timings);
    let last = 0;
    for (const cue of list) {
      expect(cue.startMs).toBeGreaterThanOrEqual(last);
      expect(cue.endMs).toBeGreaterThan(cue.startMs);
      last = cue.endMs;
    }
    expect(last, id).toBeLessThanOrEqual(
      published.clips[id + ".m4a"].duration * 1000 + 50,
    );
    expect(
      list
        .map((c) => c.text)
        .join("")
        .replace(/[^\u4e00-\u9fff]/g, ""),
      id,
    ).toBe((c.sentence + c.question).replace(/[^\u4e00-\u9fff]/g, ""));
  }
  for (const { book, page, index } of bookPages) {
    const id = `books/${book.id}-${index}`;
    const list = data[id];
    expect(list?.length, id).toBeGreaterThan(0);
    expect(list).toEqual(source.clips[`${id}.wav`].timings);
    let last = 0;
    for (const cue of list) {
      expect(cue.startMs).toBeGreaterThanOrEqual(last);
      expect(cue.endMs).toBeGreaterThan(cue.startMs);
      last = cue.endMs;
    }
    expect(last, id).toBeLessThanOrEqual(
      published.clips[`${id}.m4a`].duration * 1000 + 50,
    );
    expect(
      list
        .map((cue) => cue.text)
        .join("")
        .replace(/[^\u4e00-\u9fff]/g, ""),
    ).toBe(page.text.replace(/[^\u4e00-\u9fff]/g, ""));
  }
});

it("L1 数数和短句间留出停顿，重复的字各有对应的录音位置", () => {
  const timings = JSON.parse(
    readFileSync("assets/source/audio-timings.json", "utf8"),
  );
  for (const { book, page, index } of bookPages) {
    if (book.level !== 1) continue;
    const id = `books/${book.id}-${index}`;
    const cues = timings[id];
    let offset = 0;
    for (const [i, cue] of cues.entries()) {
      if (/[、，]/u.test(page.text[offset])) {
        expect(cue.startMs - cues[i - 1].endMs, id).toBeGreaterThan(100);
        offset++;
      }
      expect(page.text.startsWith(cue.text, offset), id).toBe(true);
      offset += cue.text.length;
    }
    expect(page.text.slice(offset), id).toMatch(/^[。！？]$/u);
  }
});

it("每个主题和每本绘本的时间轴都能单独读取且与完整记录一致", () => {
  const full = JSON.parse(
    readFileSync("assets/source/audio-timings.json", "utf8"),
  );
  const result = {};
  for (const theme of new Set(characters.map((c) => c.theme))) {
    const part = JSON.parse(
      readFileSync("public/audio/timings/sentences/" + theme + ".json", "utf8"),
    );
    expect(Object.keys(part).sort()).toEqual(
      characters
        .filter((c) => c.theme === theme)
        .map((c) => "sentences/" + c.id)
        .sort(),
    );
    Object.assign(result, part);
  }
  for (const book of books) {
    const part = JSON.parse(
      readFileSync("public/audio/timings/books/" + book.id + ".json", "utf8"),
    );
    expect(Object.keys(part).length).toBe(book.pages.length);
    Object.assign(result, part);
  }
  expect(result).toEqual(full);
});

it("互动音效在 250 KB 内，20 段 PCM 均有声音，分段间无串音", () => {
  const { revision, clips } = JSON.parse(
    readFileSync("src/data/sfx.json", "utf8"),
  );
  const wav = readFileSync("public/sfx/garden.wav");
  expect(wav.length).toBeLessThan(250000);
  expect(digest(wav).slice(0, 16)).toBe(revision);
  expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
  expect(wav.readUInt16LE(22)).toBe(1);
  expect(wav.readUInt32LE(24)).toBe(16000);
  expect(wav.readUInt16LE(34)).toBe(16);
  expect(Object.keys(clips)).toHaveLength(20);
  const samples = new Set();
  let cursor = 44;
  for (const [name, [ms, length]] of Object.entries(clips)) {
    const start = 44 + ms * 32;
    expect(start).toBeGreaterThanOrEqual(cursor);
    expect(
      wav.subarray(cursor, start).every((b) => b === 0),
      name,
    ).toBe(true);
    cursor = start + length * 32;
    const pcm = wav.subarray(start, cursor);
    expect(pcm.length).toBe(length * 32);
    let peak = 0;
    for (let i = 0; i < pcm.length; i += 2)
      peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
    expect(peak, name).toBeGreaterThan(500);
    expect(peak, name).toBeLessThanOrEqual(6800);
    samples.add(digest(pcm));
  }
  expect(samples.size).toBe(20);
});

it("暂停、点亮、寻宝与睡前引导都能离线播放，拆信后能听到书名", () => {
  for (const id of [
    "pause",
    "light",
    "hunt",
    "sleep",
    "night",
    "snore",
    "wardrobe",
    "meadow",
    "water",
    "goodnight",
  ]) {
    expect(guides[id], id).toBeTruthy();
    expect(existsSync("public/audio/guides/" + id + ".m4a")).toBe(true);
  }
  for (const book of books)
    expect(guides["gift-book-" + book.id]).toContain(book.title);
});
it("按正文位置区分毛发、发芽、动词背和轻声，所有覆盖项都指向有效汉字", () => {
  const reading = (book, i, at) =>
    books.find((b) => b.id === book).pages[i].readings?.[at];
  expect(reading("mirror", 3, 5)).toBe("fa4");
  expect(reading("seed", 1, 6)).toBe("fa1");
  expect(reading("island", 2, 2)).toBe("bei1");
  expect(reading("socks", 3, 9)).toBe("zhe5");
  for (const { page } of bookPages)
    for (const [idx, key] of Object.entries(page.readings || {})) {
      expect(page.text[idx]).toMatch(/^\p{Script=Han}$/u);
      expect(existsSync("public/audio/readings/" + key + ".m4a")).toBe(true);
    }
});
