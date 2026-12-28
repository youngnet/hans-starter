import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Flower,
  Leaf,
  MusicNotes,
  SpeakerHigh,
} from "@phosphor-icons/react";
import type { CharacterData, LearningState, ThemeId } from "../../types";
import { characters, themes } from "../../data/content";
import { Passport } from "./Passport";
import { dayKey } from "../../domain/scheduler";
import { CharacterPicture } from "../../components/CharacterPicture";
import { speakCharacter } from "../../media/audioEngine";
import { GrowthBed } from "../GardenHome/GrowthBed";
import { themeArtwork } from "../PageParts";
import "./album.css";
import Radio from "./Radio";

const perPage = 10;
const titles: Record<ThemeId, string> = {
  park: "公园",
  animals: "动物",
  body: "身体",
  family: "家人",
  numbers: "数字",
  weather: "四季",
  food: "食物",
  home: "物品",
  actions: "动作",
  opposites: "比一比",
};
export default function StickerAtlas({
  state,
  stamps,
  onStamp,
  due,
  pinyin,
  sound,
  page,
  setPage,
  gardenTheme,
  setGardenTheme,
  start,
}: {
  state: LearningState;
  stamps: Record<string, number>;
  onStamp: (position: number) => void;
  due: Pick<CharacterData, "id">[];
  pinyin: boolean;
  sound: boolean;
  page: number;
  setPage: (page: number) => void;
  gardenTheme: ThemeId;
  setGardenTheme: (theme: ThemeId) => void;
  start: (items: Pick<CharacterData, "id">[], mode?: "listen") => void;
}) {
  const now = new Date();
  const dates = Array.from(
    { length: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() },
    (_, i) => new Date(now.getFullYear(), now.getMonth(), i + 1),
  );
  const [heard, setHeard] = useState("");
  const theme = themes.find((t) => t.id === gardenTheme)!;
  const cards = characters.filter((c) => c.theme === theme.id);
  const count = Math.ceil(cards.length / perPage);
  const seen = characters.filter((c) => state.progress[c.id]).length;
  function listen(c: CharacterData) {
    setHeard(c.id);
    if (sound) void speakCharacter(c.id);
  }
  return (
    <div className="album">
      <section className="album-meadow">
        <div>
          <h1>我的汉字花园</h1>
          <p>
            {seen ? "已经种下 " + seen + " 个汉字" : "认识一个字，种下一颗种子"}
          </p>
          {sound && (
            <button
              className="button secondary"
              onClick={() => {
                const radio = document.getElementById("rhythm-radio-title");
                radio?.focus({ preventScroll: true });
                radio?.scrollIntoView({ block: "start" });
              }}
            >
              <MusicNotes size={20} weight="fill" /> 小兔留声机
            </button>
          )}
          {due.length > 0 && (
            <button
              className="button primary"
              onClick={() => start(due.slice(0, 3), "listen")}
            >
              复习一下 <ArrowRight size={19} />
            </button>
          )}
        </div>
        <GrowthBed state={state} sound={sound} />
      </section>
      <nav aria-label="主题贴纸册" className="album-covers">
        {themes.map((t) => (
          <button
            key={t.id}
            aria-label={t.name + "贴纸册"}
            aria-pressed={theme.id === t.id}
            onClick={() => {
              setGardenTheme(t.id);
              setPage(0);
              setHeard("");
            }}
          >
            <img src={themeArtwork(t.id)} alt="" />
            <span>{titles[t.id]}</span>
          </button>
        ))}
      </nav>
      <section className="album-book">
        <div className="album-heading">
          <button
            aria-label="上一页贴纸"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            <ArrowLeft size={24} />
          </button>
          <h2 aria-live="polite">
            {theme.name}{" "}
            <small>
              {page + 1} / {count}
            </small>
          </h2>
          <button
            aria-label="下一页贴纸"
            disabled={page + 1 >= count}
            onClick={() => setPage(page + 1)}
          >
            <ArrowRight size={24} />
          </button>
        </div>
        <div className="album-sheet">
          {cards.slice(page * perPage, (page + 1) * perPage).map((c) => {
            const stage = state.progress[c.id]?.stage;
            const Mark = stage === "bloom" ? Flower : Leaf;
            return (
              <div
                key={c.id}
                className={"album-sticker " + (stage ?? "waiting")}
              >
                <button
                  className="album-art"
                  aria-label={"听贴纸" + c.char}
                  onClick={() => listen(c)}
                  onAnimationEnd={() => setHeard("")}
                >
                  {stage && <Mark size={20} weight="fill" />}
                  <span className={heard === c.id ? "sticker-hop" : ""}>
                    <CharacterPicture item={c} />
                  </span>
                  {sound && <SpeakerHigh size={19} />}
                </button>
                <div className="album-word">
                  <button
                    aria-label={"点读" + c.char}
                    onClick={() => listen(c)}
                  >
                    <strong>{c.char}</strong>
                    {pinyin && <span>{c.pinyin}</span>}
                  </button>
                  <button
                    aria-label={"探索" + c.char}
                    onClick={() => start([c])}
                  >
                    <ArrowRight size={24} weight="bold" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      <Radio state={state} sound={sound} />
      <section className="passport">
        <Passport state={state} stamps={stamps} onStamp={onStamp} />
        <h2>{now.getMonth() + 1} 月的小花</h2>
        <div className="flower-days">
          {Array.from("一二三四五六日").map((w) => (
            <b key={w}>{w}</b>
          ))}
          {dates.map((date, i) => {
            const key = dayKey(+date),
              day = state.days[key];
            return (
              <span
                style={
                  i === 0
                    ? { gridColumnStart: ((date.getDay() + 6) % 7) + 1 }
                    : undefined
                }
                key={key}
                aria-label={key + "，完成 " + (day?.sessions ?? 0) + " 轮"}
              >
                {i + 1}
                {!!day?.sessions && <Flower weight="fill" />}
              </span>
            );
          })}
        </div>
      </section>
    </div>
  );
}
