import { familiar } from "../../domain/curriculum";
import { useLayoutEffect, useState } from "react";
import { Dialog } from "../../components/Dialog";
import type guides from "../../data/guides.json";
import {
  ArrowLeft,
  ArrowRight,
  LockKey,
  Plant,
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
  resting: boolean;
  bedtime: boolean;
  learning: LearningState;
  shelf: AppSnapshot["books"];
  sound: boolean;
  read: (b: Book) => void;
  learn: (items: CharacterData[]) => void;
};
export default function BookShelf({
  learning,
  resting,
  bedtime,
  shelf,
  sound,
  read,
  learn,
}: Props) {
  const [preview, setPreview] = useState<Book>();
  const available = books.filter((b) => shelf[b.id]);
  const unfinished = available
    .filter((b) => shelf[b.id].page)
    .sort(
      (a, b) => (shelf[b.id].lastReadAt ?? 0) - (shelf[a.id].lastReadAt ?? 0),
    );
  const fresh = available
    .filter((b) => !shelf[b.id].page && !shelf[b.id].readCount)
    .sort((a, b) => shelf[b.id].unlockedAt - shelf[a.id].unlockedAt);
  const first = unfinished[0] ?? fresh[0];
  const canListen = sound && !bedtime;
  const guide = available.length ? "book-shelf" : undefined;
  const levels = sections.flatMap(([name, title], i) => {
    const group = (resting ? available : books).filter(
      (b) => b.level === i + 1,
    );
    return group.length ? [{ name, title, i, group }] : [];
  });
  useLayoutEffect(() => {
    if (canListen && guide) void speakGuide(guide);
    return () => stopAudio();
  }, [canListen, guide]);
  useLayoutEffect(() => {
    if (resting) setPreview(undefined);
  }, [resting]);
  function titleAudio(b: Book) {
    if (canListen)
      void speakGuide(("gift-book-" + b.id) as keyof typeof guides);
  }
  function dismiss() {
    stopAudio();
    setPreview(undefined);
  }
  function practice(b: Book) {
    if (resting) return;
    dismiss();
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
    <section className={"book-shelf" + (bedtime ? " night-shelf" : "")}>
      <header>
        <div>
          <p>小兔的故事信箱</p>
          <h1>绘本小书屋</h1>
        </div>
        {canListen && guide && (
          <button onClick={() => void speakGuide(guide)}>
            <SpeakerHigh size={24} weight="fill" />
            听怎么玩
          </button>
        )}
      </header>
      {!available.length && (
        <p className="mail-note">
          {resting
            ? "小兔的书架还空着，明天一起找新故事吧。"
            : "点点封面，看一看要收集的种子吧。"}
        </p>
      )}
      {first && (
        <button className="shelf-first" onClick={() => read(first)}>
          <img src={first.pages[0].image} alt="" />
          <span>
            {unfinished.length ? (
              <BookmarkSimple weight="fill" />
            ) : (
              <BookOpen weight="fill" />
            )}
            {unfinished.length ? "接着读" : "新绘本寄到啦！"}
            <strong>{first.title}</strong>
          </span>
          <ArrowRight size={32} weight="bold" />
        </button>
      )}
      {levels.length > 1 && (
        <nav className="shelf-jumps" aria-label="按级别找绘本">
          {levels.map(({ name, title, i }) => (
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
      )}
      {levels.map(({ name, title, i, group }) => (
        <section key={name} id={"shelf-" + i} tabIndex={-1}>
          <h2>
            <Leaf weight="duotone" size={24} />第{name} · {title}
          </h2>
          <div className="story-grid">
            {group.map((b) => {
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
                  onClick={() => {
                    if (open) return read(b);
                    titleAudio(b);
                    setPreview(b);
                  }}
                >
                  <div className="cover-art">
                    <img alt="" src={b.pages[0].image} loading="lazy" />
                    {!open && (
                      <span className="shelf-lock">
                        <LockKey size={22} weight="fill" />
                      </span>
                    )}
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
                    {open && <ArrowRight />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {preview && !resting && (
        <Dialog
          title={preview.title}
          className="book-preview"
          onClose={dismiss}
        >
          <img src={preview.pages[0].image} alt={preview.pages[0].alt} />
          {canListen && (
            <button
              className="preview-sound"
              onClick={() => titleAudio(preview)}
            >
              <SpeakerHigh weight="fill" size={26} /> 听书名
            </button>
          )}
          <p>
            <LockKey size={24} weight="fill" /> 再认识{" "}
            {remainingLetters(preview, learning)} 个字，就能读这本书啦！
          </p>
          <div className="preview-actions">
            <button className="button secondary" onClick={dismiss}>
              <ArrowLeft weight="bold" size={28} /> 回书架
            </button>
            <button
              className="button primary"
              onClick={() => practice(preview)}
            >
              <Plant size={32} weight="duotone" /> 找种子
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
