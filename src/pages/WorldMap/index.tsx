import { useState } from "react";
import {
  CaretLeft,
  CaretRight,
  Check,
  LockSimple,
  GameController,
  EnvelopeOpen,
  House,
  MapTrifold,
} from "@phosphor-icons/react";
import type { CharacterData, LearningState, ThemeData } from "../../types";
import {
  byId,
  chapters,
  stations,
  trailProgress,
  familiar,
} from "../../domain/curriculum";
import { GardenArt } from "../../media/GardenArt";
import { chapterEnds, route } from "../../domain/trail";
import { ChapterSeal } from "../../components/ChapterSeal";
import { type Book } from "../../domain/books";
import type { AppSnapshot } from "../../domain/storage";
import { scenes, type SceneId } from "../../game/contracts";
import RabbitCompanion from "../../media/RabbitCompanion";
import { ThemeDialog } from "../../app/ThemeDialog";
import { ThemeCards } from "../PageParts";
import "./map.css";

const paths = [
  "/assets/books/sun-0.webp",
  "/assets/park.jpg",
  "/assets/game/living.webp",
  "/assets/garden/weather.webp",
];
const perPage = 5;
const x = [26, 58, 72, 42, 26];
export default function WorldMap({
  state,
  start,
  games,
  startPark,
  shelf,
  stamps,
  onStamp,
  read,
}: {
  state: LearningState;
  start: (items: Pick<CharacterData, "id">[]) => void;
  games: () => void;
  startPark: (id: SceneId) => void;
  shelf: AppSnapshot["books"];
  stamps: AppSnapshot["stamps"];
  onStamp: (position: number) => void;
  read: (book: Book) => void;
}) {
  const [theme, setTheme] = useState<ThemeData | null>(null);
  const { completed, current, remaining } = trailProgress(state);
  const here = current ?? stations[stations.length - 1];
  const [level, setLevel] = useState<number>(here.level);
  const nearby = Math.floor((here.number - 1) / perPage);
  const [part, setPart] = useState(nearby);
  const chapter = route.filter((s) => s.level === level);
  const stops = chapter.slice(part * perPage, part * perPage + perPage);
  const end = chapterEnds[level - 1];
  const rootItems =
    level === 2
      ? chapter.flatMap((s) => s.items.map((c) => byId.get(c.id)!))
      : [];
  const points = stops.map((_, i) => [x[i], 64 + 96 * i]);
  const line = points
    .map(([px, py], i) =>
      i === 0
        ? "M " + px + " " + py
        : "C " +
          points[i - 1][0] +
          " " +
          (py - 48) +
          " " +
          px +
          " " +
          (py - 48) +
          " " +
          px +
          " " +
          py,
    )
    .join(" ");
  return (
    <>
      <section className="trail" aria-label="探险地图">
        <header>
          <h1>
            <MapTrifold size={31} weight="duotone" />
            探险地图
          </h1>
          <button className="button secondary" onClick={games}>
            <GameController size={25} weight="duotone" />
            游乐场
          </button>
        </header>
        <div className="trail-chapters">
          {chapters.map((ch, i) => (
            <button
              key={ch}
              aria-pressed={level === i + 1}
              onClick={() => {
                setLevel(i + 1);
                setPart(i + 1 === here.level ? nearby : 0);
              }}
            >
              <small>第 {i + 1} 章</small>
              {ch}
            </button>
          ))}
        </div>
        <div
          className="trail-land"
          style={{
            backgroundImage:
              "linear-gradient(#fffceb54,#fff4cc33),url(" +
              paths[level - 1] +
              ")",
            height: stops.length * 96 + 34,
          }}
        >
          <svg
            viewBox={"0 0 100 " + (stops.length * 96 + 34)}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d={line}
              stroke="#fff7dc"
              strokeWidth="22"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={line}
              stroke="#b08b50"
              strokeDasharray="3 10"
              strokeWidth="4"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {stops.map(({ position, items, scene, book, accessory }, i) => {
            const done = position <= completed;
            const active = position === completed + 1;
            const title = items.map((c) => c.char).join(" ");
            return (
              <div
                className={"trail-node" + (x[i] > 50 ? " west" : "")}
                key={position}
                style={{ top: points[i][1], left: x[i] + "%" }}
              >
                <button
                  className={
                    "trail-stone " + (done ? "walked" : active ? "current" : "")
                  }
                  disabled={!active && !done}
                  aria-current={active ? "step" : undefined}
                  aria-label={
                    "第 " +
                    position +
                    " 站，" +
                    title +
                    (done ? "，再玩一次" : active ? "，一起出发" : "，还没到")
                  }
                  onClick={() => start(active ? remaining : items)}
                >
                  <span>
                    {done ? (
                      <Check weight="bold" />
                    ) : active ? (
                      position
                    ) : (
                      <LockSimple weight="fill" />
                    )}
                  </span>
                  {title}
                </button>
                {active && (
                  <RabbitCompanion className="trail-rabbit" mood="walk" />
                )}
                <div className="trail-aside">
                  {accessory && (
                    <span>
                      <GardenArt tile={accessory.tile} />
                      {accessory.name}
                    </span>
                  )}
                  {scene && (
                    <button onClick={() => startPark(scene)}>
                      <House weight="duotone" />
                      {scenes[scene].name}
                    </button>
                  )}
                  {book && (
                    <button
                      disabled={!shelf[book.id]}
                      onClick={() => read(book)}
                    >
                      <EnvelopeOpen weight="duotone" />
                      {book.title}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="trail-pages">
          <button
            aria-label="前一段路"
            disabled={!part}
            onClick={() => setPart(part - 1)}
          >
            <CaretLeft size={21} />
          </button>
          <button
            onClick={() => {
              setLevel(here.level);
              setPart(nearby);
            }}
          >
            已走过 {completed} / {route.length} 站 · 回到小兔身边
          </button>
          <button
            aria-label="后一段路"
            disabled={(part + 1) * perPage >= chapter.length}
            onClick={() => setPart(part + 1)}
          >
            <CaretRight size={21} />
          </button>
        </div>
        {stops.includes(end) && end.position <= completed && (
          <ChapterSeal
            end={end}
            at={stamps["station-" + end.position]}
            onStamp={onStamp}
          />
        )}
        {level === 2 && (
          <details className="root-grove">
            <summary>字根魔法林 · 看看认识的部件</summary>
            {[
              "木",
              "氵",
              "艹",
              "口",
              "扌",
              "犭",
              "虫",
              "目",
              "⻊",
              "饣",
              "其他",
            ].map((root) => {
              const group = rootItems.filter((c) => {
                const first = c.radicals!.parts[0];
                return root === "其他"
                  ? !"木氵艹口扌犭虫目⻊饣".includes(first)
                  : first === root;
              });
              return (
                <div key={root}>
                  <b>{root}</b>
                  {group.map((c) => (
                    <button
                      key={c.id}
                      disabled={!familiar(state, c.id)}
                      onClick={() => start([c])}
                    >
                      {c.char}
                    </button>
                  ))}
                </div>
              );
            })}
          </details>
        )}
      </section>
      <h2>选个喜欢的主题</h2>
      <ThemeCards onChoose={setTheme} state={state} />
      {theme && (
        <ThemeDialog
          theme={theme}
          state={state}
          start={start}
          onClose={() => setTheme(null)}
        />
      )}
    </>
  );
}
