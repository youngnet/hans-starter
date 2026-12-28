import { lazy, useCallback } from "react";
import type { Book } from "../domain/books";
import type { AppSnapshot } from "../domain/storage";
import type { ParkEvent } from "../game/contracts";
import { createParkSession } from "../game/session";
import type { SnapshotActions } from "./useAppSnapshot";
import type { Overlay } from "./useHashRoute";

const BedtimePlayer = lazy(() => import("./BedtimePlayer"));
const Reader = lazy(() => import("../activities/MiniBookReader"));
const Session = lazy(() => import("./Session"));
const Adventure = lazy(() => import("../game/adventure/Adventure"));
const WorldActivity = lazy(() =>
  import("../game/WorldActivity").then((m) => ({ default: m.WorldActivity })),
);

export function ActivityOverlay({
  overlay,
  resting,
  booksAllowed,
  snapshot,
  actions,
  read,
  exit,
}: {
  overlay: NonNullable<Overlay>;
  resting: boolean;
  booksAllowed: boolean;
  snapshot: AppSnapshot;
  actions: SnapshotActions;
  read: (book: Book) => void;
  exit: (stamped?: boolean) => void;
}) {
  const savePage = useCallback(
    (page: number) => {
      if (overlay.kind === "reader") actions.read(overlay.book.id, page);
    },
    [actions, overlay],
  );
  const complete = useCallback(() => {
    if (overlay.kind === "reader") actions.read(overlay.book.id, 0, true);
  }, [actions, overlay]);
  const parkEvent = useCallback(
    (event: ParkEvent) => {
      if (overlay.kind === "park") actions.park(overlay.sceneId, event);
    },
    [actions, overlay],
  );

  switch (overlay.kind) {
    case "bedtime":
      return (
        <BedtimePlayer
          stopAfterCurrent={!booksAllowed}
          snapshot={snapshot}
          mode={overlay.mode}
          onRead={actions.read}
          onExit={exit}
        />
      );
    case "reader":
      return (
        <Reader
          book={overlay.book}
          settings={
            resting
              ? { ...snapshot.settings, enableSfx: false }
              : snapshot.settings
          }
          startPage={snapshot.books[overlay.book.id]?.page ?? 0}
          onPage={savePage}
          onComplete={complete}
          onExit={exit}
        />
      );
    case "adventure":
      return (
        <Adventure
          progress={snapshot.adventure}
          extra={overlay.extra}
          fromGames={overlay.originPage === "games"}
          learning={snapshot.learning}
          sound={snapshot.settings.sound}
          pinyin={snapshot.settings.pinyin}
          enableSfx={snapshot.settings.enableSfx}
          resting={resting}
          onAction={actions.adventure}
          onExit={exit}
        />
      );
    case "park":
      return (
        <WorldActivity
          allowReplay={!resting}
          sceneId={overlay.sceneId}
          session={snapshot.scenes[overlay.sceneId] ?? createParkSession()}
          settings={snapshot.settings}
          onEvent={parkEvent}
          onExit={exit}
        />
      );
    case "session":
      return (
        <Session
          session={overlay}
          snapshot={snapshot}
          actions={actions}
          read={booksAllowed ? read : undefined}
          exit={exit}
        />
      );
  }
}
