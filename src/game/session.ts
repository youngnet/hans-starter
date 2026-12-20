import {
  sceneTasks,
  type SceneId,
  type ParkEvent,
  type ParkPhase,
  type ParkSession,
  type ParkTransition,
} from "./contracts";

const PHASES: readonly ParkPhase[] = [
  "intro",
  "explore",
  "card",
  "quiz",
  "reward",
  "complete",
];

export function createParkSession(flowerUnlocked = false): ParkSession {
  return {
    version: 1,
    taskIndex: 0,
    phase: "intro",
    heard: false,
    helped: false,
    retried: false,
    answered: false,
    flowerUnlocked,
  };
}

function noOp(session: ParkSession): ParkTransition {
  return { session, records: [] };
}

function resetQuestion(session: ParkSession): ParkSession {
  return {
    ...session,
    heard: false,
    helped: false,
    retried: false,
    answered: false,
  };
}

export function transitionPark(
  session: ParkSession,
  event: ParkEvent,
  sceneId: SceneId = "park",
): ParkTransition {
  const tasks = sceneTasks(sceneId);
  const task = tasks[session.taskIndex];

  switch (event.type) {
    case "start":
      return session.phase === "intro"
        ? { session: { ...session, phase: "explore" }, records: [] }
        : noOp(session);
    case "act":
      return session.phase === "explore" && task?.action === event.action
        ? {
            session: { ...session, phase: "card" },
            records: [{ id: task.characterId, outcome: "exposure" }],
          }
        : noOp(session);
    case "quiz":
      return session.phase === "card"
        ? { session: resetQuestion({ ...session, phase: "quiz" }), records: [] }
        : noOp(session);
    case "heard":
      return session.phase === "quiz" && !session.answered && !session.heard
        ? { session: { ...session, heard: true }, records: [] }
        : noOp(session);
    case "cancel-audio":
      return session.phase === "quiz" && !session.answered && session.heard
        ? { session: { ...session, heard: false }, records: [] }
        : noOp(session);
    case "help":
      return session.phase === "quiz" && !session.answered && !session.helped
        ? { session: { ...session, helped: true }, records: [] }
        : noOp(session);
    case "answer":
      if (session.phase !== "quiz" || session.answered || !task)
        return noOp(session);
      if (event.id !== task.characterId) {
        return session.retried
          ? noOp(session)
          : {
              session: { ...session, retried: true },
              records: [{ id: task.characterId, outcome: "incorrect" }],
            };
      }
      return {
        session: { ...session, answered: true },
        records: [
          {
            id: task.characterId,
            outcome:
              session.heard && !session.helped && !session.retried
                ? "independent"
                : "assisted",
          },
        ],
      };
    case "next":
      if (session.phase !== "quiz" || !session.answered) return noOp(session);
      if (session.taskIndex === tasks.length - 1)
        return {
          session: resetQuestion({ ...session, phase: "reward" }),
          records: [],
        };
      return {
        session: resetQuestion({
          ...session,
          phase: "explore",
          taskIndex: session.taskIndex + 1,
        }),
        records: [],
      };
    case "claim":
      return session.phase === "reward"
        ? {
            session: {
              ...resetQuestion(session),
              phase: "complete",
              flowerUnlocked: true,
            },
            records: [],
          }
        : noOp(session);
    case "restart":
      return session.phase === "complete"
        ? { session: createParkSession(session.flowerUnlocked), records: [] }
        : noOp(session);
    default:
      return noOp(session);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isValidStoredSession(
  value: unknown,
  sceneId: SceneId = "park",
): value is ParkSession {
  const tasks = sceneTasks(sceneId);
  if (!isRecord(value)) return false;
  const taskIndex = value.taskIndex;
  if (
    value.version !== 1 ||
    !Number.isSafeInteger(taskIndex) ||
    (taskIndex as number) < 0 ||
    (taskIndex as number) >= tasks.length ||
    typeof value.phase !== "string" ||
    !PHASES.includes(value.phase as ParkPhase) ||
    typeof value.heard !== "boolean" ||
    typeof value.helped !== "boolean" ||
    typeof value.retried !== "boolean" ||
    typeof value.answered !== "boolean" ||
    typeof value.flowerUnlocked !== "boolean"
  )
    return false;

  const phase = value.phase as ParkPhase;
  if (
    phase !== "quiz" &&
    (value.heard || value.retried || value.helped || value.answered)
  )
    return false;
  if (phase === "intro" && (value.taskIndex !== 0 || value.answered))
    return false;
  if ((phase === "explore" || phase === "card") && value.answered) return false;
  if (
    phase === "reward" &&
    (value.taskIndex !== tasks.length - 1 || value.answered)
  )
    return false;
  if (
    phase === "complete" &&
    (value.taskIndex !== tasks.length - 1 ||
      value.answered ||
      !value.flowerUnlocked)
  )
    return false;
  return true;
}

export function restoreParkSession(
  raw: unknown,
  sceneId: SceneId = "park",
): ParkSession {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      value = undefined;
    }
  }
  const unlocked = isRecord(value) && value.flowerUnlocked === true;
  if (!isValidStoredSession(value, sceneId)) return createParkSession(unlocked);
  return {
    version: 1,
    taskIndex: value.taskIndex,
    phase: value.phase,
    // Audio evidence is transient and cannot survive a refresh.
    heard: false,
    helped: value.helped,
    retried: value.retried,
    answered: value.answered,
    flowerUnlocked: value.flowerUnlocked,
  };
}
