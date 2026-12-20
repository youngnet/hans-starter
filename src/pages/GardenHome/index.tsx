import { useState, useEffect } from "react";
import {
  ArrowRight,
  MapTrifold,
  Flower,
  CoatHanger,
  EnvelopeOpen,
  SpeakerHigh,
  Sun,
  MoonStars,
} from "@phosphor-icons/react";
import { speakGuide } from "../../media/audioEngine";
import RabbitCompanion from "../../media/RabbitCompanion";
import { WardrobeDialog } from "./Wardrobe";
import { Meadow } from "./Meadow";
import { GardenArt } from "../../media/GardenArt";
import { landmarks, type AccessoryId } from "../../domain/garden";
import { learnedCount } from "../../domain/bookProgress";
import { upcoming } from "../../domain/trail";
import type { AppSnapshot } from "../../domain/storage";
import { trailProgress } from "../../domain/catalog";
import { GrowthBed } from "./GrowthBed";
import type { CharacterData, LearningState } from "../../types";
import "./home.css";

type HomeLetter = Pick<CharacterData, "id" | "char">;

type Props = {
  state: LearningState;
  daily: HomeLetter[];
  shelf: AppSnapshot["books"];
  due: HomeLetter[];
  wardrobe: AppSnapshot["wardrobe"];
  gardenDecor: AppSnapshot["gardenDecor"];
  onWear: (id: AccessoryId) => void;
  enableSfx: boolean;
  sound: boolean;
  start: (items: HomeLetter[], mode?: "apple") => void;
  explore: () => void;
  parkLabel: string;
  unread?: number;
  openBooks?: () => void;
  startPark: () => void;
};

function isEvening() {
  const hour = new Date().getHours();
  return hour >= 18 || hour < 7;
}
export default function GardenHome({
  state,
  daily,
  shelf,
  due,
  wardrobe,
  gardenDecor,
  onWear,
  enableSfx,
  sound,
  start,
  explore,
  parkLabel,
  unread = 0,
  openBooks,
  startPark,
}: Props) {
  const [panel, setPanel] = useState<"wardrobe" | "meadow" | null>(null);
  const [notice, setNotice] = useState("");
  const [waving, setWaving] = useState(false);
  const [dusk, setDusk] = useState(isEvening);
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      const now = new Date();
      const hour = now.getHours();
      setDusk(isEvening());
      const next = new Date(now).setHours(
        hour < 7 ? 7 : hour < 18 ? 18 : 31,
        0,
        0,
        0,
      );
      timer = window.setTimeout(refresh, next - now.getTime());
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    if (!waving) return;
    const timer = window.setTimeout(() => setWaving(false), 2600);
    return () => window.clearTimeout(timer);
  }, [waving]);
  async function greet() {
    setNotice("");
    setWaving(true);
    if (!sound) setNotice("声音关着呢，请家人帮忙打开小喇叭。");
    else if (!(await speakGuide("home")))
      setNotice("请家人陪你点绿色按钮开始。");
  }
  const { current, completed, remaining } = trailProgress(state);
  const next = upcoming(completed, shelf, wardrobe.unlocked);
  const latest = landmarks.findIndex((d) => d.id === gardenDecor.at(-1));
  const effects = sound && enableSfx;
  const reviewing = !!daily.length && daily.every((c) => due.includes(c));
  const Sky = dusk ? MoonStars : Sun;
  return (
    <section className={"garden-home" + (dusk ? " dusk" : "")}>
      <img
        className="garden-art"
        src="/assets/garden/garden.webp"
        alt=""
        fetchPriority="high"
      />
      <div className="garden-copy">
        <h1>
          小兔的<span>汉字花园</span>
        </h1>
        <div className="garden-greeting">
          <Sky size={25} weight="duotone" />
          {reviewing ? "和老朋友见面" : "今日旅程"}
        </div>
        <div className="garden-today">
          {daily.map((c) => (
            <button
              key={c.id}
              aria-label={"认识" + c.char}
              onClick={() => start([c])}
            >
              {c.char}
            </button>
          ))}
        </div>
        <button
          className="button primary garden-start"
          onClick={() => (daily.length ? start(daily) : explore())}
        >
          {daily.length ? "和小兔一起玩" : "挑个喜欢的字"}
          <ArrowRight size={24} weight="bold" />
        </button>
        <button className="garden-next" onClick={explore}>
          <MapTrifold weight="duotone" size={21} />
          {current ? (
            <>
              第 {completed + 1} 站 ·{" "}
              {next
                ? "再走 " + next.distance + " 站 · " + next.prize
                : remaining.map((c) => c.char).join(" ")}
            </>
          ) : (
            "再走一次探险小路"
          )}
        </button>
        <button className="garden-park" onClick={startPark}>
          <Flower weight="duotone" size={26} />
          {parkLabel}
          <ArrowRight size={19} />
        </button>
      </div>
      <button
        className={"garden-mail" + (unread ? " has-post" : "")}
        onClick={openBooks}
      >
        <EnvelopeOpen size={30} weight="duotone" />
        <span>{unread ? "新绘本寄到啦！" : "绘本信箱"}</span>
      </button>
      <button className="garden-bunny" aria-label="听怎么玩" onClick={greet}>
        <span className="garden-bubble">
          <SpeakerHigh size={21} weight="fill" />
          {notice || (waving ? "你好呀！" : "听怎么玩")}
        </span>
        <RabbitCompanion mood={waving ? "wave" : "idle"} />
      </button>
      {due.length > 0 && (
        <button
          className="garden-apple"
          onClick={() => start(due.slice(0, 3), "apple")}
          aria-label="帮小兔摘苹果"
        >
          <img src="/assets/pictures/ping-fruit.webp" alt="" />
          摘苹果
        </button>
      )}
      <div className="garden-play">
        <button
          className="garden-pin"
          onClick={() => setPanel("wardrobe")}
          aria-label="小兔衣橱"
        >
          <CoatHanger size={24} weight="duotone" />
          衣橱
        </button>
        <button
          className="garden-pin"
          onClick={() => setPanel("meadow")}
          aria-label="逛秘密花园"
        >
          <GardenArt sheet="landmarks" tile={latest < 0 ? 0 : latest} />
          逛花园
        </button>
      </div>
      {panel === "wardrobe" && (
        <WardrobeDialog
          wardrobe={wardrobe}
          completed={completed}
          onWear={onWear}
          effects={effects}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === "meadow" && (
        <Meadow
          decor={gardenDecor}
          count={learnedCount(state)}
          effects={effects}
          dusk={dusk}
          onClose={() => setPanel(null)}
        />
      )}
      <GrowthBed state={state} sound={sound} />
    </section>
  );
}
