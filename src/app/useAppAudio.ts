import { useEffect, useState } from "react";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { warmEffects, stopEffects } from "../media/effects";
import { stopAudio } from "../media/audioEngine";
import type { AppSettings } from "../types";

export function useAppAudio({ sound, enableSfx }: AppSettings) {
  const effectsEnabled = sound && enableSfx;
  useEffect(() => {
    if (!sound) stopAudio();
  }, [sound]);
  useEffect(() => {
    if (!effectsEnabled) {
      stopEffects();
      return;
    }
    const hidden = () => {
      if (document.hidden) stopEffects();
    };
    const warm = () => {
      window.removeEventListener("pointerup", warm, true);
      window.removeEventListener("keydown", warm, true);
      warmEffects();
    };
    window.addEventListener("pointerup", warm, true);
    window.addEventListener("keydown", warm, true);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pointerup", warm, true);
      window.removeEventListener("keydown", warm, true);
      document.removeEventListener("visibilitychange", hidden);
      stopEffects();
    };
  }, [effectsEnabled]);
  const [background, setBackground] = useState(false);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    const listener = NativeApp.addListener("appStateChange", ({ isActive }) => {
      if (disposed) return;
      if (!isActive) stopAudio();
      setBackground(!isActive);
    });
    return () => {
      disposed = true;
      void listener.then((handle) => handle.remove()).catch(() => undefined);
    };
  }, []);
  return { effectsEnabled, background };
}
