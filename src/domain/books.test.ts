import { it, expect } from "vitest";
import {
  books,
  bookJourney,
  coverage,
  unlockBooks,
  missingLetters,
  remainingLetters,
} from "./books";
import { course } from "./curriculum";
import { route } from "./trail";
import { createSnapshot, parseBackup } from "./storage";
import { markKnown, record, reviewTwins } from "./scheduler";
import { nextTwins } from "./questions";
import { existsSync } from "node:fs";
it("L1 每页分成两到三个跟读短句，数数的顿号不拆开节拍", () => {
  for (const book of books.filter((b) => b.level === 1)) {
    for (const { text } of book.pages) {
      const beats = text.replaceAll("、", "").match(/\p{Script=Han}+/gu)!;
      expect(beats.length, text).toBeGreaterThanOrEqual(2);
      expect(beats.length, text).toBeLessThanOrEqual(3);
      for (const beat of beats) {
        expect(beat.length, text).toBeGreaterThanOrEqual(2);
        expect(beat.length, text).toBeLessThanOrEqual(5);
      }
    }
  }
});

it("四级 30 本绘本正文覆盖 300 字，每页有图和两到三个彩蛋", () => {
  expect(books).toHaveLength(30);
  expect(
    [1, 2, 3, 4].map((l) => books.filter((b) => b.level === l).length),
  ).toEqual([5, 10, 8, 7]);
  expect(new Set(books.map((b) => b.id)).size).toBe(books.length);
  expect(new Set(books.flatMap((b) => b.pages.map((p) => p.image))).size).toBe(
    120,
  );
  expect(route.flatMap((stop) => (stop.book ? [stop.book] : []))).toEqual(
    books,
  );
  const seen = new Set();
  for (const b of books) {
    expect(b.pages.length).toBeGreaterThanOrEqual(4);
    expect(b.pages.length).toBeLessThanOrEqual(6);
    for (const p of b.pages) {
      const chars = p.text.match(/\p{Script=Han}/gu)!;
      chars.forEach((c) => seen.add(c));
      expect(chars.length).toBeGreaterThanOrEqual(5);
      expect(chars.length).toBeLessThanOrEqual(12);
      expect(p.alt).toBeTruthy();
      expect(existsSync("public" + p.image)).toBe(true);
      expect([2, 3]).toContain(p.spots.length);
      for (const s of p.spots)
        expect(Math.min(s.x, s.y, 100 - s.x, 100 - s.y)).toBeGreaterThanOrEqual(
          10,
        );
    }
  }
  expect(course.filter((c) => !seen.has(c.char))).toEqual([]);
});
it("沿线解锁 30 本绘本，所有解锁点至少八成正文为熟字", () => {
  let snap = createSnapshot();
  expect(bookJourney).toHaveLength(300);
  expect(new Set(bookJourney).size).toBe(300);
  let i = 0;
  for (const book of books) {
    expect(book.threshold - i).toBeGreaterThanOrEqual(6);
    expect(book.threshold - i).toBeLessThanOrEqual(book.level <= 2 ? 9 : 15);
    while (i < book.threshold) {
      expect(snap.books[book.id]).toBeUndefined();
      snap.learning = record(snap.learning, bookJourney[i++].id, "assisted");
      snap = unlockBooks(snap, 100);
    }
    expect(coverage(book, snap.learning)).toBeGreaterThanOrEqual(0.8);
    expect(snap.books[book.id]).toEqual({ unlockedAt: 100, readCount: 0 });
  }
  expect(unlockBooks(snap, 999)).toBe(snap);
});
it("uses actual vocabulary, respects parent selections and preserves unlocked pages", () => {
  let snap = createSnapshot();
  snap.learning = markKnown(
    snap.learning,
    course.slice(-30).map((c) => c.id),
    true,
  );
  expect(unlockBooks(snap).books).toEqual({});
  expect(missingLetters(books[0], snap.learning).length).toBeGreaterThan(0);
  const first = course.filter((c) => c.level === 1).map((c) => c.id);
  snap.learning = markKnown(createSnapshot().learning, first, true);
  snap = unlockBooks(snap);
  expect(Object.keys(snap.books)).toEqual(books.slice(0, 5).map((b) => b.id));
  snap.learning = markKnown(snap.learning, first, false);
  snap.books.sun.page = 3;
  expect(parseBackup(JSON.stringify(unlockBooks(snap)))?.books.sun.page).toBe(
    3,
  );
  snap.books.sun.page = 4;
  expect(parseBackup(JSON.stringify(snap))).toBeNull();
});
it("reviews both directions as one pair and never erases parental counts", () => {
  let s = createSnapshot().learning;
  s = record(s, "ri", "incorrect", 123, { chosenId: "mu-eye" });
  expect(nextTwins(s)).toBeUndefined();
  s = record(s, "mu-eye", "incorrect", 124, { chosenId: "ri" });
  const pair = nextTwins(s)!;
  expect([pair.left.char, pair.right.char].sort()).toEqual(["日", "目"]);
  const done = reviewTwins(s, pair);
  expect(nextTwins(done)).toBeUndefined();
  expect(done.confusions).toEqual(s.confusions);
  expect(done.progress).toBe(s.progress);
  const restored = parseBackup(
    JSON.stringify({ ...createSnapshot(), learning: done }),
  )!;
  expect(nextTwins(restored.learning)).toBeUndefined();
  expect(
    parseBackup(
      JSON.stringify({
        ...createSnapshot(),
        learning: { ...s, reviewedConfusions: { ri: { "mu-eye": 99 } } },
      }),
    ),
  ).toBeNull();
});

it("自由选字时，书架还需学习的字数同时满足正文覆盖率与累计门槛", () => {
  const book = books[0];
  let snap = createSnapshot();
  expect(remainingLetters(book, snap.learning)).toBe(9);
  // 只用正文以外的字达到累计门槛，避免调整课程顺序时意外认识正文里的“出”。
  const text = book.pages.map((p) => p.text).join("");
  snap.learning = markKnown(
    snap.learning,
    course
      .filter((c) => !text.includes(c.char))
      .slice(-30)
      .map((c) => c.id),
    true,
  );
  const missing = missingLetters(book, snap.learning);
  expect(remainingLetters(book, snap.learning)).toBe(8);
  for (const [i, c] of missing.entries()) {
    expect(remainingLetters(book, snap.learning)).toBe(8 - i);
    snap.learning = record(snap.learning, c.id, "assisted");
  }
  expect(remainingLetters(book, snap.learning)).toBe(0);
  expect(unlockBooks(snap).books.sun).toBeDefined();
});
