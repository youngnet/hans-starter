import { lazy, Suspense, useCallback, useState, useEffect } from "react";
import {
  readProfiles,
  saveProfiles,
  persistAppSnapshot,
  hydrateNativeSnapshot,
  type ProfileIndex,
} from "./domain/store";
import { dayKey } from "./domain/scheduler";
import { catalogById } from "./domain/catalog";
import { AboutDialog } from "./app/AboutDialog";
import { ActivityControls } from "./app/activityContext";
import { ActivityOverlay } from "./app/ActivityOverlay";
import { Footer, Header } from "./app/Navigation";
import { ParentGate } from "./app/ParentGate";
import { useAppAudio } from "./app/useAppAudio";
import { useAppSnapshot } from "./app/useAppSnapshot";
import { useHashRoute } from "./app/useHashRoute";
import { useRecommendations } from "./app/useRecommendations";
import { scenes } from "./game/contracts";
import { feedback, stopAudio } from "./media/audioEngine";
import { RabbitOutfit } from "./media/RabbitCompanion";
import GardenHome from "./pages/GardenHome";
import type { ThemeId } from "./types";

const BookShelf = lazy(() => import("./pages/BookShelf"));
const MagicWorkbench = lazy(() => import("./activities/MagicWorkbench"));
const Games = lazy(() => import("./pages/Games"));
const WorldMap = lazy(() => import("./pages/WorldMap"));
const StickerAtlas = lazy(() => import("./pages/StickerAtlas"));
const ParentHub = lazy(() => import("./pages/ParentHub"));

export default function App() {
  const [profiles, update] = useState(readProfiles);
  async function changeProfiles(next: ProfileIndex) {
    if (next.current !== profiles.current)
      await hydrateNativeSnapshot(next.current);
    await saveProfiles(next);
    stopAudio();
    update(next);
  }
  return (
    <Garden
      key={profiles.current}
      profiles={profiles}
      changeProfiles={changeProfiles}
    />
  );
}
function Garden({
  profiles,
  changeProfiles,
}: {
  profiles: ProfileIndex;
  changeProfiles: (index: ProfileIndex) => Promise<void>;
}) {
  const { snapshot, actions, storageProblem } = useAppSnapshot(
    profiles.current,
  );
  const {
    page: route,
    pause,
    home,
    overlay,
    dialog,
    setDialog,
    closeDialog,
    navigate,
    start,
    startPark,
    startAdventure,
    read,
    exit,
    bookStamp,
  } = useHashRoute(snapshot);
  const { learning: state, settings } = snapshot;
  const { effectsEnabled, background } = useAppAudio(settings);
  const { due, daily } = useRecommendations(
    state,
    settings.dailyNewLimit,
    settings.pace === "gentle" ? 2 : 3,
  );
  const today = dayKey(Date.now());
  const task =
    snapshot.daily?.day === today && snapshot.daily.profile === profiles.current
      ? snapshot.daily
      : undefined;
  const resume = task?.round;
  const displayIds = resume?.ids ?? task?.done;
  const displayed = displayIds
    ? displayIds.map((id) => catalogById.get(id)!)
    : daily;
  const [bonus, grant] = useState("");
  const [playing, setPlaying] = useState(false);
  const hour = new Date().getHours();
  const bedtime = settings.bedtime && (hour >= 20 || hour < 7);
  const over =
    settings.dailyLimitMinutes !== "unlimited" &&
    (state.days[today]?.seconds ?? 0) >= settings.dailyLimitMinutes * 60;
  const resting = (over || bedtime) && bonus !== today;
  const expired =
    overlay?.kind === "session" && overlay.daily && overlay.daily.day !== today;
  useEffect(() => {
    if (expired) home();
  }, [expired, home]);
  const booksAllowed = !over || !settings.limitBooks;
  const page =
    resting && !playing && !(route === "books" && booksAllowed)
      ? "home"
      : route;
  useEffect(() => {
    if (playing || (overlay && (overlay.kind !== "reader" || !booksAllowed)))
      grant("");
  }, [overlay, playing, booksAllowed]);
  useEffect(() => {
    if (!overlay && page !== route) home();
  }, [overlay, page, route, home]);
  const navigation = { resting, booksAllowed };
  const [albumPage, setAlbumPage] = useState(0);
  const [trailView, setTrailView] = useState<{ level: number; part: number }>();
  const [gardenTheme, setGardenTheme] = useState<ThemeId>("park");
  const [gameTheme, setGameTheme] = useState<ThemeId | "all">("all");

  const unread = Object.values(snapshot.books).filter(
    (entry) => entry.readCount === 0,
  ).length;
  const parkLabel =
    snapshot.scenes.park.phase === "intro"
      ? scenes.park.startLabel
      : snapshot.scenes.park.phase === "complete"
        ? scenes.park.visitLabel
        : scenes.park.resumeLabel;

  const showNavigation = !overlay && page !== "magic";
  const openParents = useCallback(() => setDialog("gate"), [setDialog]);
  const openAbout = useCallback(() => setDialog("about"), [setDialog]);
  const openBooks = useCallback(() => navigate("books"), [navigate]);
  const explore = useCallback(() => navigate("explore"), [navigate]);
  const games = useCallback(() => navigate("games"), [navigate]);
  const openMagic = useCallback(() => navigate("magic"), [navigate]);
  const openPark = useCallback(() => startPark(), [startPark]);
  const onStamp = useCallback(
    (position: number) => {
      actions.stamp(position);
      feedback("stamp", effectsEnabled);
    },
    [actions, effectsEnabled],
  );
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
        <Header
          page={page}
          navigate={navigate}
          openParents={openParents}
          {...navigation}
        />
      )}
      {storageProblem && (
        <div className="storage-alert" role="status">
          浏览器暂时无法保存进度。本次仍可继续探索，关闭页面后记录可能丢失。
        </div>
      )}

      <div id="main-content" tabIndex={-1}>
        <ActivityControls.Provider
          value={{
            pause,
            home,
            addSeconds: actions.addSeconds,
            resting,
            setPlaying,
            background,
          }}
        >
          <Suspense
            fallback={
              <p className="activity-loading" role="status">
                正在打开…
              </p>
            }
          >
            {expired ? null : overlay ? (
              <ActivityOverlay
                resting={resting}
                booksAllowed={booksAllowed}
                overlay={overlay}
                snapshot={snapshot}
                actions={actions}
                read={read}
                exit={exit}
              />
            ) : page === "magic" ? (
              <MagicWorkbench
                learning={state}
                discoveries={snapshot.magicDiscoveries}
                onDiscover={actions.discover}
                sound={settings.sound}
                enableSfx={settings.enableSfx}
                onExit={resting ? home : games}
              />
            ) : (
              <main
                className={
                  page === "home" ? "main-content home-main" : "main-content"
                }
              >
                {page === "home" && (
                  <GardenHome
                    listen={(mode) =>
                      navigate("home", {
                        kind: "bedtime",
                        mode,
                        originPage: "home",
                      })
                    }
                    resting={resting}
                    bedtime={bedtime}
                    booksAllowed={booksAllowed}
                    state={state}
                    daily={displayed}
                    profile={
                      profiles.profiles.length > 1
                        ? profiles.profiles.find(
                            (p) => p.id === profiles.current,
                          )
                        : undefined
                    }
                    blocked={!!dialog || background}
                    status={resume ? "resume" : task?.done ? "done" : "new"}
                    startDaily={() => {
                      if (resting) return;
                      const items = resume ? displayed : daily;
                      if (!items.length) return explore();
                      start(
                        items,
                        "learn",
                        undefined,
                        task ?? { day: today, profile: profiles.current },
                      );
                    }}
                    shelf={snapshot.books}
                    due={due}
                    wardrobe={snapshot.wardrobe}
                    gardenDecor={snapshot.gardenDecor}
                    onWear={actions.wear}
                    enableSfx={settings.enableSfx}
                    start={start}
                    parkLabel={parkLabel}
                    startPark={openPark}
                    startAdventure={() => startAdventure(bonus === today)}
                    unread={unread}
                    openBooks={openBooks}
                    sound={settings.sound}
                    explore={explore}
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
                    resting={resting}
                    bedtime={bedtime}
                    learning={state}
                    shelf={snapshot.books}
                    sound={settings.sound}
                    read={read}
                    learn={start}
                  />
                )}
                {page === "explore" && (
                  <WorldMap
                    view={trailView}
                    remember={setTrailView}
                    stamps={snapshot.stamps}
                    onStamp={onStamp}
                    state={state}
                    start={start}
                    startPark={startPark}
                    games={games}
                    shelf={snapshot.books}
                    read={read}
                  />
                )}
                {page === "games" && (
                  <Games
                    onMagic={openMagic}
                    startAdventure={() => startAdventure(bonus === today)}
                    adventure={snapshot.adventure}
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
                    pinyin={settings.pinyin}
                    sound={settings.sound}
                  />
                )}
              </main>
            )}
          </Suspense>
        </ActivityControls.Provider>
      </div>

      {showNavigation && (
        <Footer
          {...navigation}
          page={page}
          navigate={navigate}
          openAbout={openAbout}
        />
      )}
      {dialog === "gate" && (
        <ParentGate
          onClose={closeDialog}
          onHome={home}
          onPass={() => setDialog("parents")}
        />
      )}
      {dialog === "about" && <AboutDialog onClose={closeDialog} />}
      {dialog === "parents" && (
        <Suspense fallback={<p role="status">正在打开家长工作台…</p>}>
          <ParentHub
            profiles={profiles}
            changeProfiles={async (next) => {
              if (next.current !== profiles.current)
                await persistAppSnapshot(snapshot, profiles.current);
              await changeProfiles(next);
            }}
            extraRound={
              resting
                ? () => {
                    grant(today);
                    home();
                  }
                : undefined
            }
            start={(items, compare) => {
              if (!resting) start(items, "learn", compare);
            }}
            snapshot={snapshot}
            onChange={actions.setSnapshot}
            onClose={closeDialog}
          />
        </Suspense>
      )}
    </RabbitOutfit.Provider>
  );
}
