import stories from "../data/books.json";
import type { LearningState } from "../types";
import { catalogByChar, course, familiar as isFamiliar } from "./catalog";
import type { AppSnapshot } from "./storage";

type Spot = {
  x: number;
  y: number;
  label: string;
  effect: "sparkle" | "splash" | "leaf" | "heart" | "note";
};
export type BookPage = {
  readings?: Record<number, string>;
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

export function letters(book: Book) {
  return book.pages.flatMap((p) => p.text.match(/\p{Script=Han}/gu) ?? []);
}
export function familiar(c: string, state: LearningState) {
  const item = catalogByChar.get(c);
  return !!item && isFamiliar(state, item.id);
}
export function coverage(book: Book, state: LearningState) {
  const chars = letters(book);
  return chars.filter((c) => familiar(c, state)).length / chars.length;
}
export function learnedCount(state: LearningState) {
  return course.filter((c) => isFamiliar(state, c.id)).length;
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
