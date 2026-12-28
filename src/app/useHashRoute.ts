import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { Book } from "../domain/books";
import type { AppSnapshot } from "../domain/storage";
import type { DailyTask } from "../domain/daily";
import type { AccessoryId } from "../domain/garden";
import type { SceneId } from "../game/contracts";
import type { TwinPair } from "../domain/questions";
import type { ActivityMode } from "../types";
import { stopAudio, feedback } from "../media/audioEngine";

const pages = ["magic", "books", "home", "explore", "games", "garden"] as const;
export type Page = (typeof pages)[number];
export type Overlay =
  | {
      kind: "session";
      daily?: DailyTask;
      compare?: TwinPair;
      ids: string[];
      mode: ActivityMode;
      previousBooks: string[];
      previousGifts: AccessoryId[];
      originPage: Page;
    }
  | { kind: "park"; sceneId: SceneId; originPage: Page }
  | { kind: "adventure"; originPage: Page; extra: boolean }
  | { kind: "reader"; book: Book }
  | { kind: "bedtime"; mode: "books" | "rhymes"; originPage: Page }
  | null;
type AppDialog = "gate" | "parents" | "about" | null;

function readPage(): Page {
  const id = window.location.hash.slice(1);
  return pages.find((page) => page === id) ?? "home";
}

function useAndroidBack(onBack: (canGoBack: boolean) => void) {
  const handler = useRef(onBack);
  useLayoutEffect(() => {
    handler.current = onBack;
  });
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    let active = true;
    const listener = NativeApp.addListener("backButton", ({ canGoBack }) => {
      if (active) handler.current(canGoBack);
    }).catch(() => undefined);
    return () => {
      active = false;
      void listener.then((handle) => handle?.remove()).catch(() => undefined);
    };
  }, []);
}

export function useHashRoute(snapshot: AppSnapshot) {
  const returning = useRef<Page | null>(null);
  const originScroll = useRef(0);
  const restoreScroll = useRef<number | undefined>(undefined);
  const pause = useRef<(() => void) | null>(null);
  const [page, setPage] = useState(readPage);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [dialog, setDialog] = useState<AppDialog>(null);
  const [bookStamp, setBookStamp] = useState<{
    title: string;
    sound: boolean;
  }>();
  const { books, wardrobe, settings } = snapshot;

  useEffect(() => {
    if (!bookStamp) return;
    feedback("stamp", bookStamp.sound);
    const timer = window.setTimeout(() => setBookStamp(undefined), 2400);
    return () => window.clearTimeout(timer);
  }, [bookStamp]);

  const show = useCallback((next: Page, activity: Overlay = null) => {
    if (activity) originScroll.current = window.scrollY;
    setPage(next);
    setOverlay(activity);
    setDialog(null);
    setBookStamp(undefined);
    stopAudio();
    window.scrollTo({ top: 0 });
  }, []);
  useLayoutEffect(() => {
    if (overlay || restoreScroll.current === undefined) return;
    const top = restoreScroll.current;
    restoreScroll.current = undefined;
    window.scrollTo({ top });
  }, [overlay]);
  useLayoutEffect(() => {
    // Web 使用一条同地址历史接住侧滑。Android 已有原生返回事件。
    const url = window.location.href;
    const protect = () => history.pushState({ gardenActivity: true }, "", url);
    if (
      overlay &&
      Capacitor.getPlatform() !== "android" &&
      !history.state?.gardenActivity
    )
      protect();
    function onBack(event: Event) {
      if (event.type === "popstate" && returning.current) {
        const destination = returning.current;
        returning.current = null;
        if (readPage() === destination) {
          if (!location.hash) history.replaceState(null, "", "#" + destination);
          return;
        }
      }
      // 浏览器可能在同一次手势中依次发出 popstate 和 hashchange。
      if (event.type === "hashchange" && location.href === url) return;
      const modal = Array.from(document.querySelectorAll("dialog[open]")).at(
        -1,
      );
      if (!overlay && !modal) {
        if (readPage() !== page) show(readPage());
        return;
      }
      if (overlay) {
        if (event.type === "popstate") protect();
        else history.replaceState({ gardenActivity: true }, "", url);
      } else if (location.href !== url) history.pushState(null, "", url);
      if (modal) modal.dispatchEvent(new Event("cancel", { cancelable: true }));
      else pause.current?.();
    }
    window.addEventListener("popstate", onBack);
    window.addEventListener("hashchange", onBack);
    return () => {
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("hashchange", onBack);
    };
  }, [show, overlay, page]);

  const leave = useCallback(
    (destination: Page) => {
      const samePage = readPage() === destination;
      const guarded = history.state?.gardenActivity;
      if (guarded || !samePage || !location.hash)
        history.replaceState(null, "", "#" + destination);
      show(destination);
      // 同页结算时退回实际入口，避免下一次返回仍停留在原页。
      if (guarded && samePage) {
        returning.current = destination;
        history.back();
      }
    },
    [show],
  );
  const home = useCallback(() => leave("home"), [leave]);

  const navigate = useCallback(
    (next: Page, activity: Overlay = null) => {
      if (window.location.hash !== "#" + next) {
        if (history.state?.gardenActivity)
          history.replaceState(null, "", "#" + next);
        else history.pushState(null, "", "#" + next);
      }
      show(next, activity);
    },
    [show],
  );
  const start = useCallback(
    (
      items: { id: string }[],
      mode: ActivityMode = "learn",
      compare?: TwinPair,
      daily?: DailyTask,
    ) => {
      if (!items.length) return;
      show(page, {
        kind: "session",
        daily,
        ids: (mode === "learn"
          ? items.slice(0, settings.pace === "gentle" ? 2 : 3)
          : items
        ).map((c) => c.id),
        compare,
        mode,
        originPage: page,
        previousGifts: wardrobe.unlocked,
        previousBooks: Object.keys(books),
      });
    },
    [show, page, wardrobe.unlocked, books, settings.pace],
  );
  const startPark = useCallback(
    (sceneId: SceneId = "park") => {
      show(page, { kind: "park", originPage: page, sceneId });
    },
    [show, page],
  );
  const startAdventure = useCallback(
    (extra = false) => show(page, { kind: "adventure", originPage: page, extra }),
    [show, page],
  );
  const read = useCallback(
    (book: Book) => navigate("books", { kind: "reader", book }),
    [navigate],
  );
  const exit = useCallback(
    (stamped = false) => {
      if (!overlay) return;
      if (overlay.kind !== "reader") {
        if (overlay.originPage !== "home")
          restoreScroll.current = originScroll.current;
        leave(overlay.originPage);
        return;
      }
      leave("books");
      if (stamped)
        setBookStamp({
          title: overlay.book.title,
          sound: settings.sound && settings.enableSfx,
        });
    },
    [leave, overlay, settings.sound, settings.enableSfx],
  );
  const closeDialog = useCallback(() => setDialog(null), []);

  useAndroidBack((canGoBack) => {
    // 复用 Escape 的取消语义，包括子页面自行打开的衣橱、暂停等弹窗。
    const modal =
      document.activeElement?.closest("dialog[open]") ??
      Array.from(document.querySelectorAll("dialog[open]")).at(-1);
    if (modal) {
      modal.dispatchEvent(new Event("cancel", { cancelable: true }));
    } else if (dialog) closeDialog();
    else if (overlay) pause.current?.();
    else if (canGoBack) window.history.back();
    else if (page !== "home") {
      window.history.replaceState(null, "", "#home");
      show("home");
    } else void NativeApp.minimizeApp();
  });

  return {
    page,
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
  };
}
