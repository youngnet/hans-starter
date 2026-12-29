import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowsClockwise,
  Check,
  CheckCircle,
  Package,
  SpeakerHigh,
  SpeakerSlash,
} from "@phosphor-icons/react";
import { PauseDialog, useActivity } from "../../app/ActivityControls";
import { Dialog } from "../../components/Dialog";
import {
  currentPlayback,
  feedback,
  playSequence,
  stopAudio,
  type Cue,
} from "../../media/audioEngine";
import type { LearningState } from "../../types";
import { IslandPanels, ObjectArt, Sprite, Word } from "./IslandPanels";
import { SunPond } from "./SunPond";
import pondPainting from "../../../godot/adventure/art/pond-sign.png";
import {
  bonusOf,
  firstSpace,
  giftCount,
  letter,
  nameOf,
  nextSearch,
  reading,
  stillPond,
  voice,
  type Mode,
  type Panel,
} from "./island";
import {
  activities,
  fits,
  friends,
  gifts,
  isBonus,
  isFriend,
  isItem,
  isSight,
  isZone,
  items,
  owns,
  sights,
  type Sight,
  type AdventureAction,
  type AdventureProgress,
  type Item,
  type Zone,
} from "./progress";
import { useIsland } from "./useIsland";
import "./adventure.css";

type Props = {
  progress: AdventureProgress;
  fromGames: boolean;
  learning: LearningState;
  sound: boolean;
  enableSfx: boolean;
  pinyin: boolean;
  resting: boolean;
  extra?: boolean;
  onAction: (action: AdventureAction) => void;
  onExit: () => void;
};

// 家长单独批准的“再玩一轮”在开放地图里也要有终点。暂停和加载不扣时。
function useExtraRound(active: boolean, finish: (done: boolean) => void) {
  const remaining = useRef(90000);
  useEffect(() => {
    if (!active) return;
    const start = performance.now();
    const timer = setTimeout(() => finish(true), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= performance.now() - start;
    };
  }, [active, finish]);
}

export default function Adventure({
  progress,
  fromGames,
  learning,
  sound,
  enableSfx,
  pinyin,
  resting,
  extra = false,
  onAction,
  onExit,
}: Props) {
  const [mode, setMode] = useState<Mode>("walk");
  const [pond, setPond] = useState(stillPond);
  const [panel, setPanel] = useState<Panel>();
  const [paused, pause] = useState(false);
  const [selected, select] = useState<Item>();
  const [target, setTarget] = useState<Item>();
  const [wrong, setWrong] = useState<Item>();
  const [notice, message] = useState("");
  const [signs, setSigns] = useState(true);
  const [peek, setPeek] = useState<Sight>();
  const [quiet, setQuiet] = useState(false);
  const [roundOver, setRoundOver] = useState(false);
  const started = useRef(false);
  const destination = fromGames ? "游乐场" : "花园";
  const { zone, layout, night } = progress;
  const home = zone === "home";
  const placed = layout.some((obj) => obj.id === selected);
  const audible = sound && !quiet;
  const expired = roundOver || (resting && !extra);
  const blocked = paused || expired || !!panel;
  const suspend = useCallback(() => {
    stopAudio();
    pause(true);
  }, []);
  const { frame, bounds, ready, status, fail, retry, send } = useIsland({
    progress,
    mode,
    pond: mode === "pond" ? pond : undefined,
    paused: blocked,
    selected,
    signs,
    onEvent: handleGame,
  });
  useExtraRound(ready && extra && !paused && !expired, setRoundOver);
  useActivity(!ready || paused || expired, suspend);

  function soundEffect(cue: Cue) {
    feedback(cue, sound && enableSfx);
  }
  const speak = useCallback(
    (...tracks: string[]) => {
      if (!sound || document.hidden) return;
      const playing = playSequence(tracks, 175);
      const id = currentPlayback();
      void playing.then((ok) => {
        if (currentPlayback() === id) setQuiet(!ok);
      });
    },
    [sound],
  );

  useLayoutEffect(() => {
    if (expired) stopAudio();
  }, [expired]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) suspend();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", suspend);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", suspend);
      stopAudio();
    };
  }, [suspend]);
  useEffect(() => {
    if (started.current || !ready || blocked) return;
    started.current = true;
    speak(voice(home ? "welcome" : zone));
  }, [blocked, ready, speak, home, zone]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => message(""), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!peek) return;
    const timer = window.setTimeout(() => setPeek(undefined), 4900);
    return () => clearTimeout(timer);
  }, [peek]);

  function noticeSight(id: Sight) {
    if (peek === id) return;
    onAction({ type: "notice", id });
    setPeek(id);
  }

  function show(next?: Panel, action?: "read") {
    stopAudio();
    message("");
    setPeek(undefined);
    setPanel(next);
    if (!next) return;
    switch (next.kind) {
      case "friend":
        onAction({ type: "notice", id: next.who });
        if (action === "read") speak(reading(next.who));
        break;
      case "item":
      case "sight":
        if (action === "read") speak(reading(next.id));
        break;
      case "quiz":
        speak(voice(next.missed ? "another" : "pick"), reading(next.id));
        break;
      case "won":
        speak(voice(next.bonus ? "bonus" : "win"), reading(next.bonus ?? next.id));
        soundEffect("badge");
        break;
      case "found":
        speak(voice("found"), reading(next.id));
        soundEffect("correct");
        break;
    }
  }

  function walk() {
    show();
    setMode("walk");
    select(undefined);
    setTarget(undefined);
    setWrong(undefined);
  }
  function openPond() {
    show();
    setPond(stillPond);
    setMode("pond");
    speak(voice("pond"));
  }
  function visit(next: Zone) {
    walk();
    onAction({ type: "visit", zone: next });
    if (next !== "home") show({ kind: "friend", who: next });
  }
  function collect(id: Item) {
    if (home || !gifts(zone).includes(id) || owns(progress, id)) return;
    const bonus = gifts(zone).every(
      (gift) => gift === id || owns(progress, gift),
    )
      ? bonusOf(zone)
      : undefined;
    onAction({ type: "receive", id });
    show({ kind: "won", id, bonus });
  }
  function design(id?: Item) {
    if (id && !owns(progress, id)) return;
    show();
    if (!home) onAction({ type: "visit", zone: "home" });
    setMode("design");
    select(id);
    if (!id) show({ kind: "inventory" });
  }
  function noSpace() {
    message("这里放不下，换块空地吧");
  }
  function place(id: Item, col: number, row: number) {
    if (!owns(progress, id) || !home) return;
    if (!fits(layout, id, col, row)) return noSpace();
    onAction({ type: "place", id, col, row });
    select(id);
    message(nameOf(id) + "摆好啦");
    soundEffect("drop");
  }
  function search() {
    const id = nextSearch(progress, target);
    if (!id) return design();
    show();
    if (!home) onAction({ type: "visit", zone: "home" });
    select(undefined);
    setMode("search");
    setTarget(id);
    setWrong(undefined);
    speak(voice("search"), reading(id));
  }
  function guess(id: Item) {
    if (!target || !layout.some((obj) => obj.id === id)) return;
    if (id === target) {
      onAction({ type: "find", id });
      setMode("walk");
      show({ kind: "found", id });
    } else {
      setWrong(id);
      speak(reading(id), voice("another"), reading(target));
    }
  }

  // 引擎只回报操作，礼物解锁和题目判定留在宿主。
  function handleGame(type: string, value: string) {
    if (type === "pause") return suspend();
    if (mode === "pond") return;
    if (type === "pond" && mode === "walk" && home) return openPond();
    if (mode === "search") {
      if (type === "guess" && isItem(value)) guess(value);
      return;
    }
    if (mode === "design") {
      if (
        type === "select" &&
        isItem(value) &&
        layout.some((p) => p.id === value)
      )
        design(value);
      if (type === "inventory") show({ kind: "inventory" });
      if (type === "full") noSpace();
      if (type === "place") {
        let drop;
        try {
          drop = JSON.parse(value);
        } catch {
          return;
        }
        if (
          isItem(drop?.id) &&
          (drop.id === selected || layout.some((p) => p.id === drop.id))
        ) {
          place(drop.id, drop.col, drop.row);
        }
      }
      return;
    }
    if (type === "visit" && isZone(value))
      onAction({ type: "visit", zone: value });
    if (type === "sight" && signs && isSight(value)) noticeSight(value);
    if (type === "map") show({ kind: "map" });
    // 走近实物只打开卡片，点字牌才主动朗读。
    const readSign = type === "sign" && signs;
    if ((type === "friend" || readSign) && isFriend(value) && zone === value)
      show({ kind: "friend", who: value }, readSign ? "read" : undefined);
    if (
      (type === "item" || readSign) &&
      isItem(value) &&
      (home ? layout.some((p) => p.id === value) : gifts(zone).includes(value))
    ) {
      show({ kind: "item", id: value }, readSign ? "read" : undefined);
    }
    if (type === "riding" && isItem(value) && activities[value]) {
      soundEffect(
        value === "boat" ? "water" : value === "ball" ? "drop" : "wind",
      );
    }
  }
  function ride(id: Item) {
    if (!home) onAction({ type: "visit", zone: "home" });
    walk();
    // 先让 Godot 收到未暂停的庭院状态，再让小兔走过去。
    requestAnimationFrame(() => send({ type: "play", id }));
  }
  function exit() {
    stopAudio();
    onExit();
  }
  function guide() {
    if (mode === "search" && target) speak(reading(target));
    else if (mode === "design") speak(voice(placed ? "move" : "design"));
    else if (sound) speak(voice(home ? "welcome" : zone));
    else message(home ? "点地面散步，点地图找伙伴" : "点小伙伴或礼物，读一读");
  }

  return (
    <main
      className="adventure"
      aria-label="家园冒险"
      aria-busy={status === "loading"}
      data-mode={mode}
      data-zone={zone}
      data-night={night}
      data-status={status}
    >
      {status !== "failed" && (
        <iframe
          src="/adventure/index.html"
          title="星灯岛"
          ref={frame}
          inert={!ready || blocked || mode === "pond"}
          onError={fail}
        />
      )}
      <div className="isle-safe" ref={bounds} />
      {!ready ? (
        <section className="isle-loading" role="status">
          <Sprite tile={20} />
          {status === "loading" ? (
            <>
              <h1>正在前往星灯岛…</h1>
              <span className="isle-loader" />
            </>
          ) : (
            <>
              <h1>星灯岛暂时打不开</h1>
              <p>请再试一次，或回{destination}继续学习。</p>
              <button
                className="isle-action"
                onClick={() => {
                  started.current = false;
                  walk();
                  retry();
                }}
              >
                再试一次
              </button>
            </>
          )}
          <button className="isle-action plain" onClick={exit}>
            回{destination}
          </button>
        </section>
      ) : mode === "pond" ? (
        <SunPond
          state={pond}
          update={setPond}
          paused={blocked}
          audible={audible}
          pinyin={pinyin}
          speak={speak}
          effect={soundEffect}
          leave={walk}
          restart={openPond}
          suspend={suspend}
        />
      ) : (
        <div className="isle-hud" inert={blocked}>
          <header className="isle-top">
            <button
              className="isle-pad"
              aria-label="返回上一页"
              onClick={suspend}
            >
              <ArrowLeft size={24} weight="bold" />
            </button>
            <button className="isle-name" aria-label="听玩法" onClick={guide}>
              {mode === "design"
                ? "布置家园"
                : mode === "search"
                  ? "找一找"
                  : home
                    ? "小兔家"
                    : friends[zone].name}
              {audible ? (
                <SpeakerHigh size={18} weight="fill" />
              ) : (
                <SpeakerSlash size={18} />
              )}
            </button>
            {mode === "walk" ? (
              <>
                <button
                  className="isle-pad isle-sun"
                  aria-label={night ? "变成白天" : "变成夜晚"}
                  onClick={() => {
                    onAction({ type: "sky" });
                    if (signs) noticeSight(night ? "day" : "dusk");
                    soundEffect("done");
                  }}
                >
                  <Sprite tile={night ? 31 : 30} />
                </button>
                <button
                  className="isle-pad isle-sign"
                  aria-label="显示汉字牌"
                  aria-pressed={signs}
                  onClick={() => {
                    setPeek(undefined);
                    setSigns((v) => !v);
                  }}
                >
                  字
                </button>
                <button
                  className="isle-pad isle-log"
                  onClick={() => show({ kind: "book" })}
                  aria-label="汉字图鉴"
                >
                  <Sprite tile={28} />
                  <small>
                    {progress.gifts.length}/{giftCount}
                  </small>
                </button>
              </>
            ) : (
              <button className="isle-action isle-finish" onClick={walk}>
                <Check weight="bold" size={22} /> 完成
              </button>
            )}
          </header>
          {notice && (
            <div role="status" className="isle-toast">
              {notice}
            </div>
          )}
          {mode === "walk" && peek && (
            <button
              className="isle-peek"
              aria-label={"读一读，" + sights[peek].word}
              onClick={() => show({ kind: "sight", id: peek }, "read")}
            >
              <Sprite tile={sights[peek].tile} />
              <Word id={peek} />
              {audible && <SpeakerHigh size={18} weight="fill" />}
            </button>
          )}
          {mode === "walk" && (
            <nav aria-label="岛上活动" className="isle-menu">
              <button onClick={() => show({ kind: "map" })}>
                <Sprite tile={26} />
                地图
              </button>
              {home && (
                <button
                  className="isle-pond-entry"
                  aria-label="把太阳藏进水里"
                  onClick={openPond}
                >
                  <img className="isle-art" src={pondPainting} alt="" />
                  倒影
                </button>
              )}
              {home ? (
                <button
                  onClick={search}
                  aria-label={sound ? "听音找物" : "看字找物"}
                >
                  <Sprite tile={29} />
                  找一找
                </button>
              ) : (
                <button onClick={() => visit("home")}>
                  <Sprite tile={0} />
                  回家
                </button>
              )}
              {!home && (
                <button onClick={() => show({ kind: "friend", who: zone })}>
                  <Sprite tile={friends[zone].tile} />
                  {friends[zone].word}
                </button>
              )}
              <button onClick={() => design()}>
                <Sprite tile={27} />
                布置
              </button>
            </nav>
          )}
          {mode === "design" && (
            <div className="isle-tools">
              <button
                className="isle-action plain"
                onClick={() => show({ kind: "inventory" })}
              >
                <Sprite tile={36} />
                物品
              </button>
              {selected ? (
                <>
                  <button
                    className="isle-pick"
                    onClick={() => speak(reading(selected))}
                    aria-label={"再听，" + items[selected].word}
                  >
                    <ObjectArt id={selected} />
                    <b>{letter(selected).char}</b>
                  </button>
                  {placed && (
                    <>
                      <button
                        className="isle-tool"
                        onClick={() => {
                          onAction({ type: "flip", id: selected });
                          soundEffect("turn");
                        }}
                      >
                        <ArrowsClockwise size={21} weight="bold" />
                        翻面
                      </button>
                      <button
                        className="isle-tool"
                        onClick={() => {
                          onAction({ type: "store", id: selected });
                          select(undefined);
                          message("收到物品里啦");
                          soundEffect("pick");
                        }}
                      >
                        <Package size={21} weight="duotone" />
                        收起
                      </button>
                    </>
                  )}
                  <button
                    className="isle-tool"
                    onClick={() => {
                      const spot = firstSpace(progress, selected);
                      if (spot) place(selected, spot.col, spot.row);
                      else noSpace();
                    }}
                  >
                    <CheckCircle size={21} weight="duotone" />
                    帮我摆
                  </button>
                </>
              ) : (
                <strong>点物品，再点空地</strong>
              )}
            </div>
          )}
          {mode === "search" && target && (
            <section className="isle-task" aria-label="寻找物品">
              <button
                className="isle-prompt"
                onClick={guide}
                aria-label="再听一次"
              >
                {audible ? (
                  <SpeakerHigh size={29} weight="fill" />
                ) : (
                  <ObjectArt id={target} />
                )}
                <b>{letter(target).char}</b>
                <span aria-live="polite">
                  {wrong ? "再试一试" : "在哪里？"}
                </span>
                {wrong && audible && <ObjectArt id={target} />}
              </button>
              <button
                className="isle-tool"
                aria-label="换一个"
                onClick={search}
              >
                <ArrowsClockwise size={22} />
                换一个
              </button>
            </section>
          )}
        </div>
      )}
      {paused && !expired && (
        <PauseDialog
          sound={sound}
          resume={() => pause(false)}
          exit={exit}
          exitLabel={"回" + destination}
        />
      )}
      {expired && (
        <Dialog
          title="到休息时间啦"
          onClose={exit}
          className="isle-panel isle-rest"
        >
          <Sprite tile={20} />
          <p>让小兔也歇一歇，下次再来玩吧。</p>
          <button className="isle-action" onClick={exit}>
            回花园
          </button>
        </Dialog>
      )}
      {ready && panel && !paused && !expired && (
        <IslandPanels
          key={panel.kind}
          panel={panel}
          {...{
            progress,
            learning,
            pinyin,
            audible,
            show,
            speak,
            visit,
            design,
            collect,
            search,
          }}
          play={ride}
        />
      )}
    </main>
  );
}
