import { useCallback, useMemo } from "react";
import { books, type Book } from "../domain/books";
import { byId } from "../domain/curriculum";
import { accessories, type Accessory } from "../domain/garden";
import type { AppSnapshot } from "../domain/storage";
import SessionRunner from "../pages/SessionRunner";
import type { SnapshotActions } from "./useAppSnapshot";
import type { Overlay } from "./useHashRoute";

export default function Session({
  session,
  snapshot,
  actions,
  read,
  exit,
}: {
  session: Extract<Overlay, { kind: "session" }>;
  snapshot: AppSnapshot;
  actions: SnapshotActions;
  read?: (book: Book) => void;
  exit: () => void;
}) {
  const items = useMemo(
    () => session.ids.map((id) => byId.get(id)!),
    [session.ids],
  );
  const finish = useCallback(
    () => actions.finish(session.ids),
    [actions, session.ids],
  );
  const wear = useCallback(
    (item: Accessory) => actions.wear(item.id),
    [actions],
  );
  return (
    <SessionRunner
      items={items}
      compare={session.compare}
      mode={session.mode}
      readFirstReview={session.originPage === "home"}
      learning={snapshot.learning}
      settings={snapshot.settings}
      newBook={books.find(
        (b) => !!snapshot.books[b.id] && !session.previousBooks.includes(b.id),
      )}
      onRead={read}
      newAccessory={accessories.find(
        (a) =>
          snapshot.wardrobe.unlocked.includes(a.id) &&
          !session.previousGifts.includes(a.id),
      )}
      onWear={wear}
      onBuild={actions.onBuild}
      onRecord={actions.onRecord}
      onTwinsReviewed={actions.onTwinsReviewed}
      onStrokeComplete={actions.onStrokeComplete}
      onEarnBadge={actions.onEarnBadge}
      onFinish={finish}
      onExit={exit}
      onGuide={actions.heardGuide}
    />
  );
}
