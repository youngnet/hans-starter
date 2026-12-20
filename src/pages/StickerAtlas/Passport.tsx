import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  House,
  Mountains,
  TreeEvergreen,
  CastleTurret,
  MoonStars,
} from "@phosphor-icons/react";
import { ChapterSeal } from "../../components/ChapterSeal";
import { books } from "../../domain/books";
import { trailProgress } from "../../domain/curriculum";
import { chapterEnds } from "../../domain/trail";
import { sceneIds, scenes } from "../../game/contracts";
import type { LearningState } from "../../types";

const icons = [Mountains, TreeEvergreen, CastleTurret, MoonStars];
const designs = [
  ...chapterEnds.map((end, i) => ({
    id: "station-" + end.position,
    name: end.name,
    Icon: icons[i],
    kind: "station",
  })),
  ...sceneIds.map((id) => ({
    id: "scene-" + id,
    name: scenes[id].name,
    Icon: House,
    kind: "scene",
  })),
  ...books.map((book) => ({
    id: "book-" + book.id,
    name: book.title,
    Icon: BookOpen,
    kind: "book",
  })),
];
const perPage = 6;

export function Passport({
  state,
  stamps,
  onStamp,
}: {
  state: LearningState;
  stamps: Record<string, number>;
  onStamp: (position: number) => void;
}) {
  const [page, setPage] = useState(0);
  const [pressed, setPressed] = useState<string>();
  const { completed } = trailProgress(state);
  const pending = chapterEnds.filter(
    (end) =>
      end.position <= completed &&
      stamps["station-" + end.position] === undefined,
  );
  const printed = designs
    .filter((d) => stamps[d.id] !== undefined)
    .sort((a, b) => stamps[b.id] - stamps[a.id]);
  const pages = Math.max(1, Math.ceil(printed.length / perPage));
  const current = Math.min(page, pages - 1);
  const start = current * perPage;

  return (
    <section className="passport-book" aria-label="探险护照">
      <header>
        <h2>探险护照</h2>
        <span aria-live="polite">收集了 {printed.length} 枚</span>
      </header>
      {pending.length > 0 && (
        <div className="passport-press">
          {pending.map((end) => (
            <ChapterSeal
              key={end.position}
              end={end}
              onStamp={(position) => {
                setPage(0);
                setPressed("station-" + position);
                onStamp(position);
              }}
            />
          ))}
        </div>
      )}
      {!printed.length && !pending.length && (
        <p>读完一本绘本，完成场景探险，或走到一章的终点，就能盖章啦。</p>
      )}
      {printed.length > 0 && (
        <div className="passport-sheet">
          {printed
            .slice(start, start + perPage)
            .map(({ id, Icon, kind, name }) => (
              <div key={id} className={"passport-ink ink-" + kind}>
                <div
                  className={`passport-imprint${pressed === id ? " fresh-imprint" : ""}`}
                >
                  <Icon size={27} weight="duotone" />
                  <strong>{name}</strong>
                  <small>
                    {new Date(stamps[id]).toLocaleDateString("zh-CN")}
                  </small>
                </div>
              </div>
            ))}
        </div>
      )}
      {pages > 1 && (
        <div className="passport-nav">
          <button
            aria-label="上一页印章"
            disabled={!current}
            onClick={() => {
              setPressed(undefined);
              setPage(current - 1);
            }}
          >
            <ArrowLeft size={23} />
          </button>
          <span aria-live="polite">
            第 {current + 1} / {pages} 页
          </span>
          <button
            aria-label="下一页印章"
            disabled={current === pages - 1}
            onClick={() => {
              setPressed(undefined);
              setPage(current + 1);
            }}
          >
            <ArrowRight size={23} />
          </button>
        </div>
      )}
    </section>
  );
}
