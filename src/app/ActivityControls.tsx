import { useContext, useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { Books, House, Play, Ear, SpeakerSlash } from "@phosphor-icons/react";
import { Dialog } from "../components/Dialog";
import { speakGuide, stopAudio } from "../media/audioEngine";
import RabbitCompanion from "../media/RabbitCompanion";

import { ActivityControls } from "./activityContext";

// 计时和返回都跟随当前活动。暂停、后台及离开会话时立即结算余量。
export function useActivity(
  paused: boolean,
  suspend: () => void,
  onBackground = suspend,
) {
  const controls = useContext(ActivityControls);
  const pause = controls?.pause;
  useActiveTime(paused, onBackground);
  useLayoutEffect(() => {
    if (!pause) return;
    pause.current = suspend;
    return () => {
      pause.current = null;
    };
  }, [pause, suspend]);
  return controls?.home;
}

// 留声机和积木台没有全屏学习层，按一首童谣或一组积木划分回合。
export function useFreePlay(playing: boolean, onBackground?: () => void) {
  const controls = useContext(ActivityControls);
  const setPlaying = controls?.setPlaying;
  useActiveTime(!playing, onBackground);
  useLayoutEffect(() => {
    if (!playing || !setPlaying) return;
    setPlaying(true);
    return () => setPlaying(false);
  }, [playing, setPlaying]);
  return controls?.resting ?? false;
}

function useActiveTime(paused: boolean, onBackground?: () => void) {
  const controls = useContext(ActivityControls);
  const addSeconds = controls?.addSeconds;
  const background = controls?.background;
  useLayoutEffect(() => {
    if (background && !paused) onBackground?.();
  }, [background, paused, onBackground]);
  const remainder = useRef(0);
  useLayoutEffect(() => {
    if (!addSeconds || paused || background) return;
    let last = document.hidden ? null : Date.now();
    function collect() {
      if (last === null) return;
      const now = Date.now();
      while (last < now) {
        const end = Math.min(now, new Date(last).setHours(24, 0, 0, 0));
        const elapsed = remainder.current + end - last;
        const seconds = Math.floor(elapsed / 1000);
        if (seconds) addSeconds?.(seconds, end - 1);
        remainder.current = elapsed % 1000;
        last = end;
      }
      last = now;
    }
    function hide() {
      flushSync(collect);
      last = null;
    }
    function visibility() {
      if (document.visibilityState === "hidden") hide();
      else if (last === null) last = Date.now();
    }
    const timer = window.setInterval(collect, 5000);
    document.addEventListener("visibilitychange", visibility, true);
    window.addEventListener("pagehide", hide, true);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility, true);
      window.removeEventListener("pagehide", hide, true);
      collect();
    };
  }, [addSeconds, paused, background]);
}

export function PauseDialog({
  resume,
  exit,
  sound,
  shelf,
  exitLabel = "回花园",
}: {
  resume: () => void;
  exit: () => void;
  sound: boolean;
  shelf?: () => void;
  exitLabel?: string;
}) {
  const background = useContext(ActivityControls)?.background;
  useEffect(() => {
    if (!sound || exitLabel !== "回花园" || document.hidden || background)
      return;
    const timer = window.setTimeout(() => {
      if (!document.hidden) void speakGuide("pause");
    }, 80);
    return () => window.clearTimeout(timer);
  }, [sound, background, exitLabel]);
  function keepPlaying() {
    stopAudio();
    resume();
  }
  return (
    <Dialog
      title={
        exitLabel === "回花园" ? "要回花园休息了吗？" : `要${exitLabel}吗？`
      }
      onClose={keepPlaying}
      className="rest-dialog"
    >
      <RabbitCompanion mood="think" />
      <button className="button primary" onClick={keepPlaying}>
        <Play size={32} weight="fill" />
        继续玩
      </button>
      {shelf && (
        <button className="button secondary" onClick={shelf}>
          <Books size={32} weight="duotone" /> 回书架
        </button>
      )}
      <button className="button secondary" onClick={exit}>
        <House size={32} weight="duotone" />
        {exitLabel}
      </button>
    </Dialog>
  );
}

export function MutedNotice() {
  return (
    <span className="quiet-tip" role="status">
      <RabbitCompanion mood="think" />
      <Ear size={32} />
      <SpeakerSlash size={30} />
      声音关着，看图也能玩
    </span>
  );
}
