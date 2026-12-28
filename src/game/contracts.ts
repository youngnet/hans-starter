import type { LearningOutcome } from "../types";

import data from "../data/scenes.json";
import type guides from "../data/guides.json";
import type {
  SceneDefinition,
  SceneInteraction,
} from "../activities/SceneExplorer";

export type SceneId = keyof typeof data;
export type ParkCharacterId = string;
export type ParkTask = string;
export type ParkAction = string;
type SceneTask = SceneInteraction & {
  characterId: string;
  guide: keyof typeof guides;
  title: string;
  instruction: string;
  art: "can" | "full-can" | "log" | "picture";
  icon: "drop" | "bloom" | "sign" | "picture";
  effect: "fill" | "rain" | "place" | "arrive";
  alternative?: string;
};
type World = Omit<SceneDefinition, "interactions"> & {
  name: string;
  label: string;
  entry: string;
  description: string;
  introGuide: keyof typeof guides;
  intro: string;
  summary: string;
  kicker: string;
  reward: string;
  ending: string;
  claim: string;
  complete: string;
  again: string;
  startLabel: string;
  resumeLabel: string;
  visitLabel: string;
  interactions: Record<string, SceneTask>;
};
export const scenes = data as Record<SceneId, World>;
export const sceneIds = Object.keys(scenes) as SceneId[];
export function sceneTasks(id: SceneId) {
  return Object.entries(scenes[id].interactions).map(([id, task]) => ({
    ...task,
    id,
  }));
}
export const PARK_TASKS = sceneTasks("park");
export const PARK_CHARACTER_IDS = PARK_TASKS.map((t) => t.characterId);
export type ParkPhase =
  | "intro"
  | "explore"
  | "card"
  | "quiz"
  | "reward"
  | "complete";

export type ParkSession = {
  version: 1;
  taskIndex: number;
  phase: ParkPhase;
  heard: boolean;
  helped: boolean;
  retried: boolean;
  answered: boolean;
  flowerUnlocked: boolean;
};

export type ParkEvent =
  | { type: "start" }
  | { type: "act"; action: ParkAction }
  | { type: "quiz" }
  | { type: "heard" }
  | { type: "cancel-audio" }
  | { type: "help" }
  | { type: "answer"; id: string }
  | { type: "next" }
  | { type: "claim" }
  | { type: "restart" };

export type ParkRecord = { id: ParkCharacterId; outcome: LearningOutcome };
export type ParkTransition = { session: ParkSession; records: ParkRecord[] };

export type ParkSceneProps = {
  helpLevel?: number;
  onHelp?: () => void;
  onMove?: (busy: boolean) => void;
  sceneId?: SceneId;
  task: ParkTask;
  completed: boolean;
  paused: boolean;
  reducedMotion: boolean;
  onAction: (action: ParkAction) => void;
};
