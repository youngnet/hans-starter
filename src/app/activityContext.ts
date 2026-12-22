import { createContext, type RefObject } from "react";
export const ActivityControls = createContext<{
  pause: RefObject<(() => void) | null>;
  home: () => void;
  background: boolean;
  resting: boolean;
  setPlaying: (playing: boolean) => void;
  addSeconds: (seconds: number, at: number) => void;
} | null>(null);
