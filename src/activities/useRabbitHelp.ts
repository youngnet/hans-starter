import {
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
} from "react";
import { observePlayback, speechBusy } from "../media/audioEngine";
import { ActivityControls } from "../app/activityContext";

export type HelpLevel = 0 | 1 | 2 | 3;
export type HelpButton = Ref<() => void>;
const delays = [5000, 5000, 8000];

function interrupted() {
  return document.hidden || !!document.querySelector("dialog[open]");
}
function observeInterruptions(update: () => void) {
  document.addEventListener("visibilitychange", update);
  document.addEventListener("toggle", update, true);
  document.addEventListener("close", update, true);
  // 旧版 WebView 不一定派发 dialog 的 toggle 事件。
  document.addEventListener("garden-dialog", update);
  return () => {
    document.removeEventListener("visibilitychange", update);
    document.removeEventListener("toggle", update, true);
    document.removeEventListener("close", update, true);
    document.removeEventListener("garden-dialog", update);
  };
}

// 一次只安排下一次提示。提示和讲解占用的时间不算作孩子的等待时间。
export function useRabbitHelp({
  active,
  button,
  onHelp,
  lastChoice = false,
  action = "",
}: {
  active: boolean;
  button?: HelpButton;
  onHelp?: (level: HelpLevel, requested: boolean) => void;
  lastChoice?: boolean;
  action?: string | number;
}) {
  const busy = useSyncExternalStore(observePlayback, speechBusy);
  const blocked = useSyncExternalStore(observeInterruptions, interrupted);
  const background = useContext(ActivityControls)?.background;
  const [level, setLevel] = useState<HelpLevel>(0);
  const [attempt, setAttempt] = useState(0);
  const elapsed = useRef(0);
  const generation = useRef(0);
  const callback = useRef(onHelp);
  useLayoutEffect(() => {
    callback.current = onHelp;
  });
  const reset = useCallback(() => {
    generation.current++;
    elapsed.current = 0;
    setLevel(0);
    setAttempt((n) => n + 1);
  }, []);
  useLayoutEffect(reset, [action, lastChoice, reset]);

  function show(next: HelpLevel, requested: boolean) {
    if (!active || background || interrupted()) return;
    generation.current++;
    elapsed.current = 0;
    setLevel(next);
    callback.current?.(next, requested);
  }
  const request = () => show(lastChoice || level >= 2 ? 3 : 2, true);
  useImperativeHandle(button, () => request);

  useEffect(() => {
    if (!active || busy || level === 3 || blocked || background) return;
    const started = Date.now();
    const current = generation.current;
    const delay = (lastChoice ? 3000 : delays[level]) - elapsed.current;
    let fired = false;
    const timer = window.setTimeout(
      () => {
        fired = true;
        if (!speechBusy())
          show(lastChoice ? 3 : ((level + 1) as HelpLevel), false);
      },
      Math.max(0, delay),
    );
    return () => {
      window.clearTimeout(timer);
      if (!fired && generation.current === current)
        elapsed.current += Math.max(0, Date.now() - started);
    };
  }, [active, busy, blocked, background, level, lastChoice, attempt]);
  return { level, reset, request, busy };
}
