import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ArrowRight,
  BookOpen,
  Leaf,
  MapTrifold,
  Plant,
  ShieldCheck,
  SpeakerHigh,
  SpeakerSlash,
  Sun,
  Users,
} from "@phosphor-icons/react";
import { characters } from "./data/content";
import type { ActivityMode } from "./types";
import GardenHome from "./pages/GardenHome";
import { Dialog } from "./components/Dialog";
import {
  accessories,
  toggleAccessory,
  unlockGarden,
  type AccessoryId,
} from "./domain/garden";
import { RabbitOutfit } from "./media/RabbitCompanion";
import { course } from "./domain/curriculum";
import { stampStation } from "./domain/trail";
import {
  record,
  recordStrokeComplete,
  recordBadge,
  finishSession,
  reviewTwins,
  dailyJourney,
  practiceItems,
  dueItems,
} from "./domain/scheduler";
import { feedback, stopAudio } from "./media/audioEngine";
import { warmEffects, stopEffects } from "./media/effects";

import { readAppSnapshot, persistAppSnapshot } from "./domain/store";
import { transitionPark, createParkSession } from "./game/session";
import { scenes, type SceneId, type ParkEvent } from "./game/contracts";
import type {
  CharacterData,
  LearningState,
  AppSettings,
  ThemeData,
  ThemeId,
} from "./types";

import { books, unlockBooks, type Book } from "./domain/books";
import type { AppSnapshot } from "./domain/storage";
const BookShelf = lazy(() => import("./pages/BookShelf"));
const Reader = lazy(() => import("./activities/MiniBookReader"));
const SessionRunner = lazy(() => import("./pages/SessionRunner"));
const MagicWorkbench = lazy(() => import("./activities/MagicWorkbench"));
const Games = lazy(() => import("./pages/Games"));
const WorldMap = lazy(() => import("./pages/WorldMap"));
const StickerAtlas = lazy(() => import("./pages/StickerAtlas"));
const ParentHub = lazy(() => import("./pages/ParentHub"));
const ThemeVisual = lazy(() =>
  import("./pages/PageParts").then((m) => ({ default: m.ThemeVisual })),
);
const WorldActivity = lazy(() =>
  import("./game/WorldActivity").then((m) => ({ default: m.WorldActivity })),
);

type Page = "magic" | "books" | "home" | "explore" | "games" | "garden";
const pages: { id: Page; name: string; icon: typeof Leaf }[] = [
  { id: "home", name: "小兔花园", icon: Sun },
  { id: "explore", name: "探险地图", icon: MapTrifold },
  { id: "books", name: "绘本屋", icon: BookOpen },
  { id: "garden", name: "宝藏册", icon: Plant },
];
const readPage = (): Page =>
  window.location.hash === "#games" ||
  window.location.hash === "#magic" ||
  pages.some((p) => p.id === window.location.hash.slice(1))
    ? (window.location.hash.slice(1) as Page)
    : "home";
function unlockRewards(snapshot: AppSnapshot, now = Date.now()) {
  return unlockGarden(unlockBooks(snapshot, now));
}
export default function App() {
  const [snapshot, updateSnapshot] = useState(() =>
    unlockRewards(readAppSnapshot()),
  );
  const setSnapshot = useCallback(
    (change: React.SetStateAction<AppSnapshot>) => {
      const now = Date.now();
      updateSnapshot((prev) => {
        const next = typeof change === "function" ? change(prev) : change;
        return next.learning === prev.learning
          ? next
          : unlockRewards(next, now);
      });
    },
    [],
  );
  const [reading, setReading] = useState<Book | null>(null);
  const [bookStamp, setBookStamp] = useState<{ title: string; sound: boolean }>();
  const effectsEnabled = snapshot.settings.sound && snapshot.settings.enableSfx;
  useEffect(() => {
    if (!bookStamp) return;
    feedback("stamp", bookStamp.sound);
    const timer = window.setTimeout(() => setBookStamp(undefined), 2400);
    return () => window.clearTimeout(timer);
  }, [bookStamp]);
  useEffect(() => {
    if (!effectsEnabled) {
      stopEffects();
      return;
    }
    const hidden = () => {
      if (document.hidden) stopEffects();
    };
    const warm = () => {
      window.removeEventListener("pointerup", warm, true);
      window.removeEventListener("keydown", warm, true);
      warmEffects();
    };
    window.addEventListener("pointerup", warm, true);
    window.addEventListener("keydown", warm, true);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pointerup", warm, true);
      window.removeEventListener("keydown", warm, true);
      document.removeEventListener("visibilitychange", hidden);
      stopEffects();
    };
  }, [effectsEnabled]);
  const unread = Object.values(snapshot.books).filter(
    (entry) => entry.readCount === 0,
  ).length;
  function savePage(page: number, finished = false) {
    if (!reading) return;
    setSnapshot((prev) => {
      const entry = prev.books[reading.id];
      if (!entry) return prev;
      return {
        ...prev,
        ...(finished
          ? {
              learning: recordBadge(prev.learning, "reader"),
              stamps: {
                ...prev.stamps,
                ["book-" + reading.id]:
                  prev.stamps["book-" + reading.id] ?? Date.now(),
              },
            }
          : {}),
        books: {
          ...prev.books,
          [reading.id]: {
            ...entry,
            page,
            readCount: entry.readCount + Number(finished),
          },
        },
      };
    });
  }
  const state = snapshot.learning;
  const setState = useCallback(
    (update: LearningState | ((previous: LearningState) => LearningState)) => {
      setSnapshot((previous) => ({
        ...previous,
        learning:
          typeof update === "function" ? update(previous.learning) : update,
      }));
    },
    [],
  );
  const [storageProblem, setStorageProblem] = useState(false);

  const [page, setPage] = useState<Page>(readPage);
  const navPage = page === "games" ? "explore" : page;
  const [active, setActive] = useState<{
    items: CharacterData[];
    mode: ActivityMode;
    key: number;
    previousBooks: string[];
    previousGifts: AccessoryId[];

    originPage: Page;
  } | null>(null);
  const [parkActive, setParkActive] = useState<{
    originPage: Page;
    sceneId: SceneId;
  } | null>(null);
  const sceneId = parkActive?.sceneId ?? "park";
  const parkLabel =
    snapshot.scenes.park.phase === "intro"
      ? scenes.park.startLabel
      : snapshot.scenes.park.phase === "complete"
        ? scenes.park.visitLabel
        : scenes.park.resumeLabel;
  const parkEvent = useCallback(
    (event: ParkEvent) => {
      setSnapshot((previous) => {
        const current = previous.scenes[sceneId] ?? createParkSession();
        const next = transitionPark(current, event, sceneId);
        if (next.session === current) return previous;
        let learning = next.records.reduce(
          (value, entry) =>
            record(
              value,
              entry.id,
              entry.outcome,
              Date.now(),
              event.type === "answer" ? { chosenId: event.id } : {},
            ),
          previous.learning,
        );
        if (event.type === "claim" && current.phase === "reward") {
          learning = recordBadge(
            finishSession(
              learning,
              Object.values(scenes[sceneId].interactions).map(
                (t) => t.characterId,
              ),
            ),
            "scene",
          );
        }
        return {
          ...previous,
          learning,
          ...(event.type === "claim" && current.phase === "reward"
            ? {
                stamps: {
                  ...previous.stamps,
                  ["scene-" + sceneId]:
                    previous.stamps["scene-" + sceneId] ?? Date.now(),
                },
              }
            : {}),
          scenes: { ...previous.scenes, [sceneId]: next.session },
        };
      });
    },
    [sceneId, setSnapshot],
  );
  const [dialog, setDialog] = useState<"gate" | "parents" | "about" | null>(
    null,
  );
  const [theme, setTheme] = useState<ThemeData | null>(null);
  const [gateValue, setGateValue] = useState("");
  const [albumPage, setAlbumPage] = useState(0);
  const [gardenTheme, setGardenTheme] = useState<ThemeId>("park");
  const [gameTheme, setGameTheme] = useState<ThemeId | "all">("all");

  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setClock(Date.now());
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const due = useMemo(
    () => dueItems(course, state, Math.max(clock, Date.now())),
    [state, clock],
  );
  const daily = useMemo(
    () =>
      dailyJourney(
        course,
        state,
        snapshot.settings.dailyNewLimit,
        Math.max(clock, Date.now()),
      ),
    [state, clock, snapshot.settings.dailyNewLimit],
  );
  useEffect(() => {
    let current = true;
    try {
      void persistAppSnapshot(snapshot).then(
        () => {
          if (current) setStorageProblem(false);
        },
        () => {
          if (current) setStorageProblem(true);
        },
      );
    } catch {
      setStorageProblem(true);
    }
    return () => {
      current = false;
    };
  }, [snapshot]);
  useEffect(() => {
    const onHash = () => {
      setBookStamp(undefined);
      setDialog(null);
      setTheme(null);
      setPage(readPage());
      setReading(null);
      setActive(null);
      setParkActive(null);
      stopAudio();
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (!snapshot.settings.sound) stopAudio();
  }, [snapshot.settings.sound]);

  function onStamp(position: number) {
    const at = Date.now();
    setSnapshot((prev) => stampStation(prev, position, at));
    feedback("stamp", effectsEnabled);
  }
  function navigate(next: Page) {
    setBookStamp(undefined);
    setActive(null);
    setParkActive(null);
    setPage(next);
    setReading(null);
    if (window.location.hash !== `#${next}`)
      window.history.pushState(null, "", `#${next}`);
    stopAudio();
    window.scrollTo({ top: 0 });
  }
  function start(items: CharacterData[], mode: ActivityMode = "learn") {
    if (!items.length) return;
    setTheme(null);
    setDialog(null);
    setParkActive(null);
    stopAudio();
    setActive({
      items,
      mode,
      key: Date.now(),
      previousGifts: snapshot.wardrobe.unlocked,
      previousBooks: Object.keys(snapshot.books),
      originPage: page,
    });
    window.scrollTo({ top: 0 });
  }
  function startPark(sceneId: SceneId = "park") {
    setActive(null);
    setTheme(null);
    setDialog(null);
    stopAudio();
    setParkActive({ originPage: page, sceneId });
    window.scrollTo({ top: 0 });
  }
  function settings<K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K],
  ) {
    setSnapshot((s) => ({ ...s, settings: { ...s.settings, [key]: value } }));
  }

  function wear(id: AccessoryId) {
    setSnapshot((s) => toggleAccessory(s, id));
  }
  const showNavigation = !active && !parkActive && !reading && page !== "magic";
  return (
    <RabbitOutfit.Provider value={snapshot.wardrobe.equipped}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        跳到主要内容
      </a>
      {showNavigation && (
        <header
          className={
            page === "home" ? "site-header home-header" : "site-header"
          }
        >
          <div className="header-inner">
            <button
              className="brand"
              onClick={() => navigate("home")}
              aria-label="小小汉字园首页"
            >
              <span className="brand-mark">
                <Plant size={29} weight="duotone" />
              </span>
              <span>
                小小汉字园<small>看图 · 听音 · 认字</small>
              </span>
            </button>
            <nav aria-label="主导航">
              {pages.map((p) => (
                <button
                  key={p.id}
                  className={
                    !active && !parkActive && navPage === p.id ? "active" : ""
                  }
                  onClick={() => navigate(p.id)}
                  aria-current={
                    !active && !parkActive && navPage === p.id
                      ? "page"
                      : undefined
                  }
                >
                  <p.icon size={22} weight="duotone" /> {p.name}
                </button>
              ))}
            </nav>
            <div className="header-actions">
              <button
                className="icon-button sound-toggle"
                onClick={() => settings("sound", !snapshot.settings.sound)}
                aria-label={snapshot.settings.sound ? "关闭声音" : "开启声音"}
                aria-pressed={snapshot.settings.sound}
              >
                {snapshot.settings.sound ? (
                  <SpeakerHigh size={21} />
                ) : (
                  <SpeakerSlash size={21} />
                )}
              </button>
              <button
                className="parent-button"
                onClick={() => {
                  setGateValue("");
                  setDialog("gate");
                }}
              >
                <Users size={19} /> <span>家长专区</span>
              </button>
            </div>
          </div>
        </header>
      )}
      {storageProblem && (
        <div className="storage-alert" role="status">
          浏览器暂时无法保存进度。本次仍可继续探索，关闭页面后记录可能丢失。
        </div>
      )}

      <div id="main-content" tabIndex={-1}>
        <Suspense
          fallback={
            <p className="activity-loading" role="status">
              正在翻开绘本…
            </p>
          }
        >
          {reading ? (
            <Reader
              book={reading}
              settings={snapshot.settings}
              startPage={snapshot.books[reading.id]?.page ?? 0}
              onPage={savePage}
              onComplete={() => savePage(0, true)}
              onExit={(stamped) => {
                navigate("books");
                if (stamped)
                  setBookStamp({ title: reading.title, sound: effectsEnabled });
              }}
              onToggleSound={() => settings("sound", !snapshot.settings.sound)}
            />
          ) : parkActive ? (
            <WorldActivity
              sceneId={sceneId}
              session={snapshot.scenes[sceneId] ?? createParkSession()}
              settings={snapshot.settings}
              onEvent={parkEvent}
              onToggleSound={() => settings("sound", !snapshot.settings.sound)}
              onExit={() => navigate(parkActive.originPage)}
            />
          ) : active ? (
            <SessionRunner
              key={active.key}
              items={active.items}
              mode={active.mode}
              learning={state}
              settings={snapshot.settings}
              newBook={books.find(
                (b) =>
                  !!snapshot.books[b.id] &&
                  !active.previousBooks.includes(b.id),
              )}
              onRead={(b) => {
                navigate("books");
                setReading(b);
              }}
              newAccessory={accessories.find(
                (a) =>
                  snapshot.wardrobe.unlocked.includes(a.id) &&
                  !active.previousGifts.includes(a.id),
              )}
              onWear={(item) => wear(item.id)}
              onBuild={(id) => setState((s) => record(s, id, "build"))}
              onRecord={(id, result, evidence) =>
                setState((s) => record(s, id, result, Date.now(), evidence))
              }
              onTwinsReviewed={(pair) => setState((s) => reviewTwins(s, pair))}
              onStrokeComplete={(id) =>
                setState((s) => recordStrokeComplete(s, id))
              }
              onEarnBadge={(id, at) => setState((s) => recordBadge(s, id, at))}
              onFinish={() =>
                setState((s) =>
                  finishSession(
                    s,
                    active.items.map((c) => c.id),
                  ),
                )
              }
              onExit={() => navigate(active.originPage)}
              onToggleSound={() => settings("sound", !snapshot.settings.sound)}
            />
          ) : page === "magic" ? (
            <MagicWorkbench
              learning={state}
              discoveries={snapshot.magicDiscoveries}
              onDiscover={(char) =>
                setSnapshot((s) =>
                  s.magicDiscoveries.includes(char)
                    ? s
                    : { ...s, magicDiscoveries: [...s.magicDiscoveries, char] },
                )
              }
              sound={snapshot.settings.sound}
              enableSfx={snapshot.settings.enableSfx}
              onExit={() => navigate("games")}
            />
          ) : (
            <main
              className={
                page === "home" ? "main-content home-main" : "main-content"
              }
            >
              {page === "home" && (
                <GardenHome
                  state={state}
                  daily={daily}
                  shelf={snapshot.books}
                  due={due}
                  wardrobe={snapshot.wardrobe}
                  gardenDecor={snapshot.gardenDecor}
                  onWear={wear}
                  enableSfx={snapshot.settings.enableSfx}
                  start={start}
                  parkLabel={parkLabel}
                  startPark={() => startPark()}
                  unread={unread}
                  openBooks={() => navigate("books")}
                  sound={snapshot.settings.sound}
                  explore={() => navigate("explore")}
                />
              )}
              {page === "books" && bookStamp && (
                <div className="book-stamp-notice" role="status">
                  <span className="fresh-imprint">
                    《{bookStamp.title}》已盖进探险护照
                  </span>
                </div>
              )}
              {page === "books" && (
                <BookShelf
                  learning={state}
                  shelf={snapshot.books}
                  sound={snapshot.settings.sound}
                  read={(b) => {
                    setBookStamp(undefined);
                    stopAudio();
                    setReading(b);
                    window.scrollTo({ top: 0 });
                  }}
                  learn={(items) => start(items)}
                />
              )}
              {page === "explore" && (
                <WorldMap
                  stamps={snapshot.stamps}
                  onStamp={onStamp}
                  state={state}
                  start={start}
                  onChoose={setTheme}
                  startPark={startPark}
                  games={() => navigate("games")}
                  shelf={snapshot.books}
                  read={(b) => {
                    navigate("books");
                    setReading(b);
                  }}
                />
              )}
              {page === "games" && (
                <Games
                  onMagic={() => navigate("magic")}
                  discoveries={snapshot.magicDiscoveries.length}
                  {...{
                    state,
                    gameTheme,
                    setGameTheme,
                    start,
                    startPark,
                    sessions: snapshot.scenes,
                  }}
                />
              )}
              {page === "garden" && (
                <StickerAtlas
                  onStamp={onStamp}
                  onTurnOn={() => settings("sound", true)}
                  {...{
                    state,
                    due,
                    page: albumPage,
                    setPage: setAlbumPage,
                    gardenTheme,
                    setGardenTheme,
                    start,
                  }}
                  stamps={snapshot.stamps}
                  pinyin={snapshot.settings.pinyin}
                  sound={snapshot.settings.sound}
                />
              )}
            </main>
          )}
        </Suspense>
      </div>

      {showNavigation && page !== "home" && (
        <footer className="site-footer">
          <div>
            <Plant size={20} />
            <span>小小汉字园</span>
            <span className="footer-separator">·</span>
            <span>和汉字一起，慢慢长大</span>
          </div>
          <button onClick={() => setDialog("about")}>
            关于这座小花园 <ArrowRight size={15} />
          </button>
        </footer>
      )}
      {showNavigation && (
        <nav className="mobile-nav" aria-label="移动主导航">
          {pages.map((p) => (
            <button
              key={p.id}
              className={navPage === p.id ? "active" : ""}
              onClick={() => navigate(p.id)}
              aria-current={navPage === p.id ? "page" : undefined}
            >
              <p.icon
                size={23}
                weight={navPage === p.id ? "fill" : "regular"}
              />
              <span>{p.name}</span>
            </button>
          ))}
        </nav>
      )}

      {theme && (
        <Dialog
          title={theme.name}
          onClose={() => setTheme(null)}
          className="theme-dialog"
        >
          <Suspense fallback={null}>
            <ThemeVisual theme={theme} dialog />
          </Suspense>
          <p>{theme.description}</p>
          <div className="theme-letter-list">
            {theme.characters.map((id) => {
              const c = characters.find((c) => c.id === id)!;
              return (
                <button
                  key={id}
                  onClick={() => start([c])}
                  aria-label={`单独认识${c.char}`}
                >
                  {c.char}
                  {state.progress[id] && <Leaf size={12} />}
                </button>
              );
            })}
          </div>
          <p className="small muted">点一个字，或者点下面的绿色按钮。</p>
          <button
            className="button primary full-width"
            disabled={
              !practiceItems(
                characters.filter((c) => c.theme === theme.id),
                state,
              ).length
            }
            onClick={() =>
              start(
                practiceItems(
                  characters.filter((c) => c.theme === theme.id),
                  state,
                ),
              )
            }
          >
            开始玩 <ArrowRight size={20} />
          </button>
        </Dialog>
      )}
      {dialog === "gate" && (
        <Dialog title="请爸爸妈妈来帮忙" onClose={() => setDialog(null)}>
          <div className="gate-icon">
            <Users size={42} weight="duotone" />
          </div>
          <p>查看学习记录、调整教学设置或备份花园。</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (gateValue === "286") setDialog("parents");
            }}
          >
            <label className="input-label" htmlFor="parent-code">
              请输入数字 <strong>286</strong>
            </label>
            <input
              id="parent-code"
              className="gate-input"
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              value={gateValue}
              onChange={(e) => setGateValue(e.target.value.replace(/\D/g, ""))}
            />
            <button
              type="submit"
              className="button primary full-width"
              disabled={gateValue !== "286"}
            >
              进入家长专区 <ArrowRight size={19} />
            </button>
          </form>
        </Dialog>
      )}
      {dialog === "parents" && (
        <Suspense fallback={<p role="status">正在打开家长工作台…</p>}>
          <ParentHub
            start={start}
            snapshot={snapshot}
            onChange={setSnapshot}
            onClose={() => setDialog(null)}
          />
        </Suspense>
      )}
      {dialog === "about" && (
        <Dialog title="让好奇心，慢慢发芽" onClose={() => setDialog(null)}>
          <div className="gate-icon">
            <Plant size={46} weight="duotone" />
          </div>
          <p>小小汉字园是一座给 4–6 岁孩子和家长一起探索的识字小花园。</p>
          <p>
            从生活中的 {characters.length}
            个汉字开始，通过图片、读音和小游戏，让汉字变成能看见、能听见的小发现。
          </p>
          <p>
            这里没有排名，也不需要每次都记住。建议家长陪伴，每次一小会儿，玩完就去真实的世界找一找。
          </p>
          <div className="privacy-note">
            <ShieldCheck size={22} />
            <p>
              读音使用普通话合成音频。只有点「开始跟读」才会使用麦克风，在本机检测音量，不保存或上传声音。学习记录仅供陪学参考。
            </p>
          </div>
        </Dialog>
      )}
    </RabbitOutfit.Provider>
  );
}
