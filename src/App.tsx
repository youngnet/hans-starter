import { lazy, Suspense, useCallback, useState } from "react";
import { AboutDialog } from "./app/AboutDialog";
import { ActivityOverlay } from "./app/ActivityOverlay";
import { Footer, Header } from "./app/Navigation";
import { ParentGate } from "./app/ParentGate";
import { useAppAudio } from "./app/useAppAudio";
import { useAppSnapshot } from "./app/useAppSnapshot";
import { useHashRoute } from "./app/useHashRoute";
import { useRecommendations } from "./app/useRecommendations";
import { scenes } from "./game/contracts";
import { feedback } from "./media/audioEngine";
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
  const { snapshot, actions, storageProblem } = useAppSnapshot();
  const {
    page,
    overlay,
    dialog,
    setDialog,
    closeDialog,
    navigate,
    start,
    startPark,
    read,
    exit,
    bookStamp,
  } = useHashRoute(snapshot);
  const { learning: state, settings } = snapshot;
  const effectsEnabled = useAppAudio(settings);
  const { due, daily } = useRecommendations(state, settings.dailyNewLimit);
  const [albumPage, setAlbumPage] = useState(0);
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
          sound={settings.sound}
          toggleSound={actions.toggleSound}
          openParents={openParents}
        />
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
              正在打开…
            </p>
          }
        >
          {overlay ? (
            <ActivityOverlay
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
              onExit={games}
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
                  onWear={actions.wear}
                  enableSfx={settings.enableSfx}
                  start={start}
                  parkLabel={parkLabel}
                  startPark={openPark}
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
                  learning={state}
                  shelf={snapshot.books}
                  sound={settings.sound}
                  read={read}
                  learn={start}
                />
              )}
              {page === "explore" && (
                <WorldMap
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
                  onTurnOn={actions.turnOn}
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
      </div>

      {showNavigation && (
        <Footer page={page} navigate={navigate} openAbout={openAbout} />
      )}
      {dialog === "gate" && (
        <ParentGate onClose={closeDialog} onPass={() => setDialog("parents")} />
      )}
      {dialog === "about" && <AboutDialog onClose={closeDialog} />}
      {dialog === "parents" && (
        <Suspense fallback={<p role="status">正在打开家长工作台…</p>}>
          <ParentHub
            start={start}
            snapshot={snapshot}
            onChange={actions.setSnapshot}
            onClose={closeDialog}
          />
        </Suspense>
      )}
    </RabbitOutfit.Provider>
  );
}
