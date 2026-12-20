import stories from "../data/books.json";
import type { LearningState } from "../types";
import { course, familiar as isFamiliar } from "./curriculum";
import type { AppSnapshot } from "./storage";

type Spot = {
  x: number;
  y: number;
  label: string;
  effect: "sparkle" | "splash" | "leaf" | "heart" | "note";
};
export type BookPage = {
  text: string;
  image: string;
  alt: string;
  spots: Spot[];
};
export type Book = {
  id: string;
  title: string;
  threshold: number;
  level: number;
  pages: BookPage[];
};
export const books: Book[] = stories as Book[];
const byChar = new Map(course.map((item) => [item.char, item]));
export { bookJourney } from "./curriculum";
function letters(book: Book) {
  return book.pages.flatMap((p) => p.text.match(/\p{Script=Han}/gu) ?? []);
}
function familiar(c: string, state: LearningState) {
  const item = byChar.get(c);
  return !!item && isFamiliar(state, item.id);
}
export function coverage(book: Book, state: LearningState) {
  const chars = letters(book);
  return chars.filter((c) => familiar(c, state)).length / chars.length;
}
export function missingLetters(book: Book, state: LearningState) {
  const chars = letters(book);
  const candidates = [...new Set(chars)].filter(
    (c) =>
      !familiar(c, state) && (byChar.get(c)?.level ?? Infinity) <= book.level,
  );
  const frequency = (char: string) => chars.filter((c) => c === char).length;
  // 按正文出现频率依次补字，到达八成即可开始独立点读。
  const ordered = candidates.sort((a, b) => frequency(b) - frequency(a));
  let hits = chars.filter((c) => familiar(c, state)).length;
  const required = [];
  for (const c of ordered) {
    if (hits >= chars.length * 0.8) break;
    required.push(byChar.get(c)!);
    hits += frequency(c);
  }
  return required;
}
export function learnedCount(state: LearningState) {
  return course.filter((c) => isFamiliar(state, c.id)).length;
}
export function remainingLetters(book: Book, state: LearningState) {
  return Math.max(
    book.threshold - learnedCount(state),
    missingLetters(book, state).length,
  );
}
export function unlockBooks(
  snapshot: AppSnapshot,
  now = Date.now(),
): AppSnapshot {
  const total = learnedCount(snapshot.learning);
  const added = books.filter(
    (b) =>
      !snapshot.books[b.id] &&
      total >= b.threshold &&
      coverage(b, snapshot.learning) >= 0.8,
  );
  if (!added.length) return snapshot;
  const updated = { ...snapshot.books };
  for (const b of added) updated[b.id] = { unlockedAt: now, readCount: 0 };
  return { ...snapshot, books: updated };
}
