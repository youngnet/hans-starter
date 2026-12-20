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
import type { AccessoryId } from "../domain/garden";
import type { SceneId } from "../game/contracts";
import type { ActivityMode } from "../types";
import { stopAudio, feedback } from "../media/audioEngine";

const pages = ["magic", "books", "home", "explore", "games", "garden"] as const;
export type Page = (typeof pages)[number];
export type Overlay =
  | {
      kind: "session";
      ids: string[];
      mode: ActivityMode;
      previousBooks: string[];
      previousGifts: AccessoryId[];
      originPage: Page;
    }
  | { kind: "park"; sceneId: SceneId; originPage: Page }
  | { kind: "reader"; book: Book }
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
    setPage(next);
    setOverlay(activity);
    setDialog(null);
    setBookStamp(undefined);
    stopAudio();
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const onHash = () => show(readPage());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [show]);

  const navigate = useCallback(
    (next: Page, activity: Overlay = null) => {
      if (window.location.hash !== "#" + next)
        window.history.pushState(null, "", "#" + next);
      show(next, activity);
    },
    [show],
  );
  const start = useCallback(
    (items: { id: string }[], mode: ActivityMode = "learn") => {
      if (!items.length) return;
      show(page, {
        kind: "session",
        ids: items.map((c) => c.id),
        mode,
        originPage: page,
        previousGifts: wardrobe.unlocked,
        previousBooks: Object.keys(books),
      });
    },
    [show, page, wardrobe.unlocked, books],
  );
  const startPark = useCallback(
    (sceneId: SceneId = "park") => {
      show(page, { kind: "park", originPage: page, sceneId });
    },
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
        show(overlay.originPage);
        return;
      }
      show("books");
      if (stamped)
        setBookStamp({
          title: overlay.book.title,
          sound: settings.sound && settings.enableSfx,
        });
    },
    [show, overlay, settings.sound, settings.enableSfx],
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
    else if (overlay) exit();
    else if (canGoBack) window.history.back();
    else if (page !== "home") {
      window.history.replaceState(null, "", "#home");
      show("home");
    } else void NativeApp.minimizeApp();
  });

  return {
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
  };
}
