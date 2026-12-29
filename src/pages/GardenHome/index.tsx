import { lazy, useState, useEffect, useLayoutEffect } from "react";
import {
  Flower,
  SpeakerHigh,
  Sun,
  MoonStars,
  BookOpen,
  Check,
} from "@phosphor-icons/react";
import {
  speakGuide,
  speakCharacter,
  playSequence,
  stopAudio,
} from "../../media/audioEngine";
import { avatars, type Profile } from "../../domain/store";
import { useRabbitHelp } from "../../activities/useRabbitHelp";
import {
  PawPrint,
  GardenStar,
  Mailbox,
  AppleBasket,
  HatStand,
  SleepingRabbit,
} from "./GardenObjects";
import RabbitCompanion from "../../media/RabbitCompanion";
import { WardrobeDialog } from "./Wardrobe";
import { Meadow } from "./Meadow";
import { GardenArt } from "../../media/GardenArt";
import { accessories, landmarks, type AccessoryId } from "../../domain/garden";
import { learnedCount } from "../../domain/bookProgress";
import { upcoming } from "../../domain/trail";
import type { AppSnapshot } from "../../domain/storage";
import { trailProgress } from "../../domain/catalog";
import { dayKey } from "../../domain/scheduler";
import { GrowthBed } from "./GrowthBed";
import type { CharacterData, LearningState } from "../../types";
import "./home.css";

const Treasure = lazy(() => import("./Treasure"));
type HomeLetter = Pick<CharacterData, "id" | "char">;

type Props = {
  resting: boolean;
  bedtime: boolean;
  booksAllowed: boolean;
  listen: (mode: "books" | "rhymes") => void;
  state: LearningState;
  daily: HomeLetter[];
  profile?: Profile;
  blocked?: boolean;
  status?: "new" | "resume" | "done";
  startDaily?: () => void;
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
  startAdventure: () => void;
};

function isEvening() {
  const hour = new Date().getHours();
  return hour >= 18 || hour < 7;
}

// 只在本次打开应用期间记住提示，离开再回花园不重复播放，也不写入学习档案。
const invited = new Set<string>();
function SunRipple({ profile }: { profile: string }) {
  const [visible, setVisible] = useState(() => !invited.has(profile));
  useEffect(() => {
    if (!visible) return;
    invited.add(profile);
    const timer = window.setTimeout(() => setVisible(false), 4200);
    return () => window.clearTimeout(timer);
  }, [profile, visible]);
  if (!visible) return null;
  return (
    <svg className="garden-ripple" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#fffefa" />
      <circle cx="24" cy="24" r="19" fill="#fff1bc" />
      <g stroke="#d67929" strokeWidth="2" strokeLinecap="round">
        <circle cx="24" cy="23" r="8" fill="#ffb737" />
        <path d="M24 8v3M12 13l3 2M36 13l-3 2M9 22h3M39 22h-3" />
      </g>
      <path d="M5 24h38a19 19 0 0 1-38 0" fill="#49b9bd" />
      <path
        d="M12 28h24m-19 5h14m-10 5h6"
        stroke="#fff3ac"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function GardenHome({
  state,
  resting,
  bedtime,
  booksAllowed,
  listen,
  daily,
  status = "new",
  startDaily,
  profile,
  blocked,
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
  startAdventure,
}: Props) {
  const [panel, setPanel] = useState<"wardrobe" | "meadow" | "hunt" | null>(
    null,
  );
  const [notice, setNotice] = useState("");
  const [waving, setWaving] = useState(false);
  const [dusk, setDusk] = useState(isEvening);
  const done = status === "done";
  const profileId = profile?.id ?? "default";
  const today = dayKey(Date.now());
  const showRipple =
    done &&
    !blocked &&
    !panel &&
    ["ri", "shui"].every((id) => {
      const at = state.progress[id]?.completedAt;
      return (
        at !== undefined &&
        dayKey(at) === today &&
        daily.some((c) => c.id === id)
      );
    });
  const help = useRabbitHelp({
    active: !resting && !done && !blocked && !panel,
    action: status,
    onHelp: (level) => {
      if (level >= 2) setWaving(true);
    },
  });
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
    help.request();
    if (!sound || !(await speakGuide(done ? "done" : "home")))
      setNotice(done ? "今天完成啦！" : "点绿色三角吧！");
  }
  const { current, completed } = trailProgress(state);
  const next = upcoming(completed, shelf, wardrobe.unlocked);
  const latest = landmarks.findIndex((d) => d.id === gardenDecor.at(-1));
  const effects = sound && enableSfx;
  const reviewing = !!daily.length && daily.every((c) => due.includes(c));
  const Sky = dusk ? MoonStars : Sun;
  const prize = accessories.find((a) => a.name === next?.prize);
  const recent = Object.entries(state.progress)
    .filter(([, p]) => p.completedAt !== undefined)
    .sort(([, a], [, b]) => b.lastSeenAt - a.lastSeenAt)[0]?.[0];
  const hasRhymes = Object.keys(state.badges).some(
    (id) =>
      id.startsWith("theme-") &&
      state.badges[id as keyof typeof state.badges]?.tier === 3,
  );
  const night = resting && bedtime;
  const canHearBooks = booksAllowed && sound && Object.keys(shelf).length > 0;
  useLayoutEffect(() => {
    if (resting && sound)
      void speakGuide(night && canHearBooks ? "night" : "sleep");
    return stopAudio;
  }, [resting, night, canHearBooks, sound]);
  function progress() {
    if (!next) return explore();
    setWaving(true);
    setNotice("再走 " + next.distance + " 站 · " + next.prize);
    if (!sound) return;
    const distance = [
      "one",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
      "eight",
      "nine",
      "ten",
    ][next.distance - 1];
    const gift = prize
      ? "gift-" + prize.id
      : next.prize === "绘本来信"
        ? "book-prize"
        : "path-prize";
    void playSequence([
      ...(distance ? ["guides/steps-" + distance] : []),
      "guides/" + gift,
    ]);
  }
  function close() {
    stopAudio();
    setPanel(null);
  }

  return (
    <section
      data-task={status}
      data-profile={!!profile}
      data-help={help.level}
      onPointerDownCapture={help.reset}
      className={
        "garden-home" + (resting ? " dusk resting" : dusk ? " dusk" : "")
      }
    >
      <img
        className="garden-art"
        src="/assets/garden/garden.webp"
        alt=""
        fetchPriority="high"
      />
      <div className="garden-copy">
        <h1>
          {resting ? (
            night ? (
              "晚安，小兔"
            ) : (
              "小兔休息啦"
            )
          ) : (
            <>
              小兔的<span>汉字花园</span>
            </>
          )}
        </h1>
        {resting ? (
          <div className="night-actions">
            {canHearBooks && (
              <button
                className="button primary"
                onClick={() => listen("books")}
              >
                <BookOpen size={26} />
                连续听绘本
              </button>
            )}
            {booksAllowed && night && hasRhymes && sound && (
              <button
                className="button secondary"
                onClick={() => listen("rhymes")}
              >
                <SpeakerHigh size={26} />
                连续听童谣
              </button>
            )}
            <p>明天再一起种花吧</p>
          </div>
        ) : (
          <>
            <div className="garden-greeting">
              {profile && (
                <span aria-label={"当前档案：" + profile.name}>
                  {avatars[profile.avatar]}
                </span>
              )}
              {done ? (
                <Check size={28} weight="bold" />
              ) : status === "resume" ? (
                <PawPrint />
              ) : (
                <Sky size={25} weight="duotone" />
              )}
              {done
                ? "今日小任务完成啦"
                : status === "resume"
                  ? "接着上次玩"
                  : reviewing
                    ? "和老朋友见面"
                    : "今日旅程"}
            </div>
            <div className="garden-today">
              {daily.map((c) => (
                <button
                  key={c.id}
                  aria-label={(done ? "重听" : "认识") + c.char}
                  onClick={() => {
                    if (!done) start([c]);
                    else if (sound) void speakCharacter(c.id);
                  }}
                >
                  {c.char}
                  {done && <Check size={21} weight="bold" />}
                </button>
              ))}
            </div>
            <div className="garden-actions">
              <button
                className={
                  "button primary garden-start" +
                  (help.level > 0 ? " rabbit-focus" : "") +
                  (help.level >= 2 ? " rabbit-point" : "")
                }
                onClick={
                  startDaily ??
                  (() => (daily.length ? start(daily) : explore()))
                }
              >
                <svg
                  aria-hidden="true"
                  width="1.4em"
                  height="1.4em"
                  viewBox="0 0 24 24"
                >
                  <path
                    fill="currentColor"
                    d="M4 4Q4 1 7 2L21 10Q24 12 21 14L7 22Q4 23 4 20Z"
                  />
                </svg>
                {done
                  ? "再玩一轮"
                  : status === "resume"
                    ? "继续玩"
                    : daily.length
                      ? "和小兔一起玩"
                      : "挑个喜欢的字"}
              </button>
              <button
                className="button garden-adventure"
                onClick={startAdventure}
              >
                <img alt="" src="/assets/garden/island.png" />
                家园冒险
                {showRipple && <SunRipple key={profileId} profile={profileId} />}
              </button>
            </div>
            <div className="garden-route">
              <button
                className="garden-next"
                aria-label={
                  current && next
                    ? "第 " +
                      (completed + 1) +
                      " 站，再走 " +
                      next.distance +
                      " 站，" +
                      next.prize
                    : "探险地图"
                }
                onClick={progress}
              >
                {Array.from({ length: Math.min(completed, 3) }, (_, i) => (
                  <PawPrint key={i} />
                ))}
                {Array.from({ length: next?.distance ?? 0 }, (_, i) => (
                  <i key={i} />
                ))}
                {prize ? (
                  <GardenArt tile={prize.tile} />
                ) : next?.prize === "绘本来信" ? (
                  <GardenArt tile={15} />
                ) : (
                  <GardenStar />
                )}
              </button>
              {recent && (
                <button
                  aria-label="生活寻宝卡"
                  className="garden-hunt"
                  onClick={() => setPanel("hunt")}
                >
                  <GardenStar />
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {resting ? (
        <button
          className="garden-bunny sleeping"
          aria-label="小兔睡着了"
          onClick={() => {
            if (sound) void speakGuide("snore");
          }}
        >
          <SleepingRabbit night={night} />
        </button>
      ) : (
        <button className="garden-bunny" aria-label="听怎么玩" onClick={greet}>
          <span className="garden-bubble">
            <SpeakerHigh size={21} weight="fill" />
            {waving
              ? notice || (done ? "今天完成啦！" : "点绿色三角吧！")
              : done
                ? "你做到了！"
                : "听怎么玩"}
          </span>
          <RabbitCompanion
            mood={waving || done ? "wave" : help.level > 0 ? "think" : "idle"}
            paused={blocked || !!panel}
          />
        </button>
      )}
      <div className="garden-play">
        {booksAllowed && (
          <button
            className={
              "garden-mail garden-object" +
              (unread && !resting ? " has-post" : "")
            }
            onClick={openBooks}
            aria-label={unread ? "新绘本寄到啦！" : "绘本信箱"}
          >
            <Mailbox unread={!!unread && !resting} />
          </button>
        )}
        {!resting && due.length > 0 && (
          <button
            className="garden-apple garden-object"
            onClick={() => start(due.slice(0, 3), "apple")}
            aria-label="帮小兔摘苹果"
          >
            <AppleBasket />
          </button>
        )}
        {!resting && (
          <button className="garden-park" onClick={startPark}>
            <Flower weight="duotone" size={26} />
            {parkLabel}
          </button>
        )}
        {!resting && (
          <button
            className="garden-object"
            onClick={() => {
              setPanel("wardrobe");
              if (sound) void speakGuide("wardrobe");
            }}
            aria-label="小兔衣橱"
          >
            <HatStand />
          </button>
        )}
        <button
          className="garden-object"
          onClick={() => {
            setPanel("meadow");
            if (sound && !resting && gardenDecor.length)
              void speakGuide("meadow");
          }}
          aria-label="逛秘密花园"
        >
          <GardenArt sheet="landmarks" tile={latest < 0 ? 0 : latest} />
        </button>
      </div>
      {panel === "hunt" && recent && (
        <Treasure id={recent} sound={sound} effects={effects} close={close} />
      )}
      {panel === "wardrobe" && (
        <WardrobeDialog
          wardrobe={wardrobe}
          completed={completed}
          onWear={onWear}
          effects={effects}
          onClose={close}
        />
      )}
      {panel === "meadow" && (
        <Meadow
          decor={gardenDecor}
          count={learnedCount(state)}
          effects={effects && !resting}
          resting={resting}
          dusk={dusk || resting}
          onClose={close}
        />
      )}
      {!resting && <GrowthBed state={state} sound={sound} />}
    </section>
  );
}
