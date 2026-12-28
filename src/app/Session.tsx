import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { planDailyRound } from "../domain/session";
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
  // 固定本次打开时的步骤。答对后存档会先行一步，当前页仍要显示答对反馈。
  const [round] = useState(
    () =>
      session.daily &&
      (session.daily.round ??
        planDailyRound(
          Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
          items,
          snapshot.settings,
          snapshot.learning,
        )),
  );
  useLayoutEffect(() => {
    if (round && session.daily && !session.daily.round)
      actions.startDaily({ ...session.daily, round });
  }, [round, session.daily, actions]);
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
      dailyRound={round}
      onDaily={actions.daily}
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
      returnToSource={session.originPage !== "home"}
      onGuide={actions.practiceGuide}
    />
  );
}
