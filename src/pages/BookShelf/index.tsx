import { familiar } from "../../domain/curriculum";
import { useEffect } from "react";
import {
  ArrowRight,
  BookOpen,
  BookmarkSimple,
  Leaf,
  SpeakerHigh,
} from "@phosphor-icons/react";
import {
  books,
  bookJourney,
  remainingLetters,
  missingLetters,
  type Book,
} from "../../domain/books";
import type { AppSnapshot } from "../../domain/storage";
import type { CharacterData, LearningState } from "../../types";
import { speakGuide, stopAudio } from "../../media/audioEngine";
import "../../components/ChapterSeal.css";
import "./shelf.css";

const sections = [
  ["一级", "山水之间"],
  ["二级", "身边的故事"],
  ["三级", "小镇的一天"],
  ["四级", "四季与远方"],
];

type Props = {
  learning: LearningState;
  shelf: AppSnapshot["books"];
  sound: boolean;
  read: (b: Book) => void;
  learn: (items: CharacterData[]) => void;
};
export default function BookShelf({
  learning,
  shelf,
  sound,
  read,
  learn,
}: Props) {
  const fresh = books.some((b) => shelf[b.id]?.readCount === 0);
  useEffect(() => {
    if (sound && fresh) void speakGuide("book-mail");
    return () => stopAudio();
  }, [sound, fresh]);
  function practice(b: Book) {
    const needed = missingLetters(b, learning);
    const more = bookJourney.filter((c) => !familiar(learning, c.id));
    learn(
      [...new Set([...needed, ...more])].slice(
        0,
        Math.min(3, remainingLetters(b, learning)),
      ),
    );
  }
  return (
    <section className="book-shelf">
      <header>
        <div>
          <p>小兔的故事信箱</p>
          <h1>绘本小书屋</h1>
        </div>
        <button disabled={!sound} onClick={() => void speakGuide("book-shelf")}>
          <SpeakerHigh size={24} weight="fill" />
          听怎么玩
        </button>
      </header>
      {fresh && <p className="mail-note">新绘本寄到啦！</p>}
      <nav className="shelf-jumps" aria-label="按级别找绘本">
        {sections.map(([name, title], i) => (
          <button
            key={name}
            aria-label={`跳到${name}，${title}`}
            onClick={() => {
              const group = document.getElementById("shelf-" + i);
              group?.focus({ preventScroll: true });
              group?.scrollIntoView({ block: "start" });
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      {sections.map(([name, title], i) => (
        <section key={name} id={"shelf-" + i} tabIndex={-1}>
          <h2>
            <Leaf weight="duotone" size={24} />第{name} · {title}
          </h2>
          <div className="story-grid">
            {books
              .filter((b) => b.level === i + 1)
              .map((b) => {
                const entry = shelf[b.id],
                  open = !!entry;
                const left = open ? 0 : remainingLetters(b, learning);
                const action = open
                  ? entry.page
                    ? "接着读"
                    : entry.readCount
                      ? "再读一次"
                      : "读故事"
                  : left
                    ? "再学 " + left + " 字"
                    : "学故事里的字";
                return (
                  <button
                    key={b.id}
                    className={"story-cover" + (open ? " open" : "")}
                    aria-label={b.title + "，" + action}
                    onClick={() => (open ? read(b) : practice(b))}
                  >
                    <div className="cover-art">
                      <img alt="" src={b.pages[0].image} loading="lazy" />
                      {open && !entry.readCount && !entry.page && (
                        <span>新书</span>
                      )}
                    </div>
                    <strong>{b.title}</strong>
                    <span>
                      {open ? (
                        entry.page ? (
                          <BookmarkSimple weight="fill" />
                        ) : (
                          <BookOpen weight="duotone" />
                        )
                      ) : (
                        <Leaf weight="duotone" />
                      )}
                      {action}
                      <ArrowRight />
                    </span>
                  </button>
                );
              })}
          </div>
        </section>
      ))}
    </section>
  );
}
