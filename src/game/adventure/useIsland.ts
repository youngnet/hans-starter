import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { stopAudio } from "../../media/audioEngine";
import type { AdventureProgress } from "./progress";
import type { Mode, PondState } from "./island";

type Engine = Window & {
  HanziAdventure?: { receive?: (message: string) => void };
};

type State = {
  progress: AdventureProgress;
  paused: boolean;
  mode: Mode;
  pond?: PondState;
  selected?: string;
  signs: boolean;
  onEvent: (type: string, value: string) => void;
};

export function useIsland({
  progress,
  paused,
  mode,
  pond,
  selected,
  signs,
  onEvent,
}: State) {
  const frame = useRef<HTMLIFrameElement>(null);
  const bounds = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [reduced, reduce] = useState(
    () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  const ready = status === "ready";
  const send = useCallback((message: object) => {
    const game = frame.current?.contentWindow as Engine | null;
    game?.HanziAdventure?.receive?.(JSON.stringify(message));
  }, []);
  const fail = useCallback(() => {
    stopAudio();
    setStatus("failed");
  }, []);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const change = () => reduce(!!media?.matches);
    media?.addEventListener?.("change", change);
    return () => media?.removeEventListener?.("change", change);
  }, []);

  // 事件只绑定在当前的同源 iframe。场景没有写学习、复习和整份存档的接口。
  useLayoutEffect(() => {
    const target = frame.current;
    if (!target) return;
    function receive(event: Event) {
      const detail = (event as CustomEvent).detail;
      if (detail?.type === "failed") fail();
      else if (detail?.type === "ready") setStatus("ready");
      else if (
        ready &&
        !paused &&
        !document.hidden &&
        typeof detail?.type === "string"
      ) {
        onEvent(
          detail.type,
          typeof detail.value === "string" ? detail.value : "",
        );
      }
    }
    target.addEventListener("adventure", receive);
    return () => target.removeEventListener("adventure", receive);
  }, [ready, paused, onEvent, fail]);

  useLayoutEffect(() => {
    if (!ready) return;
    send({
      type: "state",
      mode,
      pond,
      paused,
      selected: selected ?? "",
      reduced,
      signs,
      night: progress.night,
      layout: progress.layout,
      zone: progress.zone,
      received: progress.gifts,
    });
  }, [send, ready, mode, pond, paused, selected, reduced, progress, signs]);

  // 布置与寻物时避开悬浮工具栏，留给引擎的区域按比例传递，兼容不同 DPR。
  useLayoutEffect(() => {
    const area = bounds.current;
    const target = frame.current;
    if (!area || !target || !ready) return;
    const measure = () => {
      const box = area.getBoundingClientRect();
      const game = target.getBoundingClientRect();
      if (box.width && box.height && game.width && game.height) {
        send({
          type: "bounds",
          x: (box.left - game.left) / game.width,
          y: (box.top - game.top) / game.height,
          width: box.width / game.width,
          height: box.height / game.height,
        });
      }
    };
    measure();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    observer?.observe(area);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [send, ready, mode]);

  useEffect(() => {
    if (status !== "loading" || paused) return;
    const id = setTimeout(fail, 45000);
    return () => clearTimeout(id);
  }, [status, paused, fail]);

  return {
    frame,
    bounds,
    ready,
    status,
    fail,
    retry: () => setStatus("loading"),
    send,
  };
}
