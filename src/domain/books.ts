import type { LearningState } from "../types";
import { course } from "./curriculum";
import { letters, familiar, learnedCount, type Book } from "./bookProgress";

export { bookJourney } from "./curriculum";
export {
  books,
  coverage,
  learnedCount,
  unlockBooks,
  type Book,
  type BookPage,
} from "./bookProgress";

const byChar = new Map(course.map((item) => [item.char, item]));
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
export function remainingLetters(book: Book, state: LearningState) {
  return Math.max(
    book.threshold - learnedCount(state),
    missingLetters(book, state).length,
  );
}
