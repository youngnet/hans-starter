export type ThemeId =
  | "park"
  | "animals"
  | "body"
  | "family"
  | "numbers"
  | "weather"
  | "food"
  | "home"
  | "actions"
  | "opposites";
export type CharacterData = {
  id: string;
  char: string;
  pinyin: string;
  word: string;
  meaning: string;
  parentTip: string;
  words: string[];
  sentence: string;
  question: string;
  shapeHint: string;
  emoji: string;
  level: 1 | 2 | 3 | 4;
  category: "pictograph" | "ideograph" | "compound" | "abstract";
  radicals?: { parts: string[]; distractor: string; hint: string };
  confusables: string[];
  theme: ThemeId;
};
export type ThemeData = {
  id: ThemeId;
  name: string;
  subtitle: string;
  description: string;
  color: string;
  characters: string[];
};
export type AnswerResult = "independent" | "assisted" | "incorrect";
export type LearningOutcome = "exposure" | AnswerResult;
export type Settings = {
  sound: boolean;
  pinyin: boolean;
  sessionMinutes: 5 | 8 | 10;
};
export const BADGE_IDS = [
  "learn",
  "listen",
  "pair",
  "scene",
  "listening",
  "trying",
  "revisit",
  "builder",
  "writer",
  "twins",
  "reader",
  "words-10",
  "words-100",
  "words-300",
  "chapter-1",
  "chapter-2",
  "chapter-3",
  "chapter-4",
  "theme-park",
  "theme-animals",
  "theme-body",
  "theme-family",
  "theme-numbers",
  "theme-weather",
  "theme-food",
  "theme-home",
  "theme-actions",
  "theme-opposites",
] as const;
export type BadgeId = (typeof BADGE_IDS)[number];
export type EffortBadgeId = Extract<
  BadgeId,
  "listening" | "trying" | "revisit"
>;
export type BadgeRecords = Partial<
  Record<
    BadgeId,
    {
      earnedAt: number;
      tier?: 1 | 2 | 3;
      upgradedAt?: number;
      featuredId?: string;
    }
  >
>;

export type ActivityMode = "learn" | "listen" | "pair" | "apple";
export type MasteryStage = "seed" | "sprout" | "bud" | "bloom";
export const assistanceReasons = [
  "retry",
  "picture",
  "sample",
  "muted",
  "unavailable",
] as const;
export type Assistance = (typeof assistanceReasons)[number];
export type LearningEvent = {
  at: number;
  outcome: LearningOutcome | "stroke" | "build";
  chosenId?: string;
  assistance?: Assistance;
};
export type CharacterProgress = {
  stage: MasteryStage;
  firstSeenAt: number;
  lastSeenAt: number;
  completedAt?: number;
  dueAt: number;
  intervalDays: number;
  independentCount: number;
  assistedCount: number;
  incorrectCount: number;
  spacedStreak: number;
  lastIndependentAt?: number;
  lastAttemptAt?: number;
  lastResult?: AnswerResult;
  budSince?: number;
  strokeCompleted: boolean;
  buildCount: number;
  history: LearningEvent[];
};
export type LearningState = {
  progress: Record<string, CharacterProgress>;
  parentKnown: string[];
  confusions: Record<string, Record<string, number>>;
  reviewedConfusions: Record<string, Record<string, number>>;
  sessions: number;
  badges: BadgeRecords;
  days: Record<string, { sessions: number; ids: string[]; seconds?: number }>;
};
export const activityGuides = [
  "listen",
  "fill",
  "pair",
  "build",
  "stroke",
  "light",
  "twins",
] as const;
export type ActivityGuide = (typeof activityGuides)[number];
export type AppSettings = Settings & {
  dailyLimitMinutes: 10 | 15 | 20 | 30 | "unlimited";
  limitBooks: boolean;
  bedtime: boolean;
  pace: "gentle" | "steady";
  setupDone: boolean;
  heardGuides: ActivityGuide[];
  guidePractice?: Partial<Record<ActivityGuide, 1>>;
  enableStroke: boolean;
  enableSfx: boolean;
  enableSpeakAlong: boolean;
  enableMicrophone?: boolean;
  dailyNewLimit: 1 | 2 | 3;
  quizChoices: "auto" | 2 | 3 | 4;
};
