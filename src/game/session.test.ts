import { describe, expect, it } from "vitest";
import {
  createParkSession,
  restoreParkSession,
  transitionPark,
} from "./session";
import type { ParkSession } from "./contracts";

const move = (session: ParkSession, event: Parameters<typeof transitionPark>[1]) =>
  transitionPark(session, event);

const inQuiz = (action: "fill-water" | "water-flower" | "place-wood" = "fill-water") => {
  let session = move(createParkSession(), { type: "start" }).session;
  session = move(session, { type: "act", action }).session;
  return move(session, { type: "quiz" }).session;
};

describe("公园学习会话状态机", () => {
  it("按 intro → explore → card → quiz 开始，并只在匹配动作时展示当前字卡", () => {
    const initial = createParkSession();
    expect(initial).toEqual({
      version: 1,
      taskIndex: 0,
      phase: "intro",
      heard: false,
      helped: false,
      retried: false,
      answered: false,
      flowerUnlocked: false,
    });
    const started = move(initial, { type: "start" });
    expect(started).toEqual({
      session: { ...initial, phase: "explore" },
      records: [],
    });
    expect(move(started.session, { type: "act", action: "water-flower" })).toEqual({
      session: started.session,
      records: [],
    });
    const card = move(started.session, { type: "act", action: "fill-water" });
    expect(card).toEqual({
      session: { ...started.session, phase: "card" },
      records: [{ id: "shui", outcome: "exposure" }],
    });
    expect(move(card.session, { type: "quiz" }).session).toMatchObject({
      phase: "quiz",
      heard: false,
      helped: false,
      retried: false,
      answered: false,
    });
  });

  it("只接受当前字的正确答案，并按听音、提示、重试分类记录", () => {
    const plain = inQuiz();
    const withoutAudio = move(plain, { type: "answer", id: "shui" });
    expect(withoutAudio).toEqual({
      session: { ...plain, answered: true },
      records: [{ id: "shui", outcome: "assisted" }],
    });

    let heard = inQuiz();
    heard = move(heard, { type: "heard" }).session;
    expect(move(heard, { type: "answer", id: "shui" }).records).toEqual([
      { id: "shui", outcome: "independent" },
    ]);

    let helped = inQuiz();
    helped = move(helped, { type: "help" }).session;
    helped = move(helped, { type: "heard" }).session;
    expect(move(helped, { type: "answer", id: "shui" }).records).toEqual([
      { id: "shui", outcome: "assisted" },
    ]);

    let retried = inQuiz();
    const wrong = move(retried, { type: "answer", id: "hua" });
    expect(wrong).toEqual({
      session: { ...retried, retried: true },
      records: [{ id: "shui", outcome: "incorrect" }],
    });
    retried = wrong.session;
    const correctAfterRetry = move(retried, { type: "answer", id: "shui" });
    expect(correctAfterRetry).toEqual({
      session: { ...retried, answered: true },
      records: [{ id: "shui", outcome: "assisted" }],
    });
  });

  it("cancel-audio 只在未答题 quiz 中清除听音证据，并保留提示与重试", () => {
    let session = inQuiz();
    session = {
      ...session,
      heard: true,
      helped: true,
      retried: true,
    };
    expect(move(session, { type: "cancel-audio" })).toEqual({
      session: { ...session, heard: false },
      records: [],
    });

    const answered = { ...session, answered: true };
    expect(move(answered, { type: "cancel-audio" })).toEqual({ session: answered, records: [] });

    for (const phase of ["intro", "explore", "card", "reward", "complete"] as const) {
      const otherPhase = {
        ...session,
        phase,
        taskIndex: phase === "reward" || phase === "complete" ? 2 : 0,
        answered: false,
        flowerUnlocked: phase === "complete" ? true : session.flowerUnlocked,
      };
      expect(move(otherPhase, { type: "cancel-audio" })).toEqual({ session: otherPhase, records: [] });
    }
  });

  it("错误答案只记录一次，已答题后重复答案和不合时序事件均无操作", () => {
    let session = inQuiz();
    const wrong = move(session, { type: "answer", id: "hua" });
    session = wrong.session;
    expect(move(session, { type: "answer", id: "mu" })).toEqual({ session, records: [] });
    const answered = move(session, { type: "answer", id: "shui" });
    expect(answered.records).toEqual([{ id: "shui", outcome: "assisted" }]);
    expect(move(answered.session, { type: "answer", id: "shui" })).toEqual({
      session: answered.session,
      records: [],
    });
    expect(move(answered.session, { type: "next" }).session).toMatchObject({
      phase: "explore",
      taskIndex: 1,
      heard: false,
      helped: false,
      retried: false,
      answered: false,
    });
    expect(move(answered.session, { type: "claim" })).toEqual({
      session: answered.session,
      records: [],
    });
    expect(move(createParkSession(), { type: "restart" })).toEqual({
      session: createParkSession(),
      records: [],
    });
  });

  it("三题按顺序推进到 reward，claim 完成，restart 保留解锁状态", () => {
    let session = createParkSession();
    for (const [action, id] of [
      ["fill-water", "shui"],
      ["water-flower", "hua"],
      ["place-wood", "mu"],
    ] as const) {
      if (session.phase === "intro") session = move(session, { type: "start" }).session;
      session = move(session, { type: "act", action }).session;
      session = move(session, { type: "quiz" }).session;
      session = move(session, { type: "answer", id }).session;
      const next = move(session, { type: "next" });
      session = next.session;
      if (id === "mu") expect(session).toMatchObject({ phase: "reward", taskIndex: 2 });
    }
    const completed = move(session, { type: "claim" });
    expect(completed).toEqual({
      session: {
        version: 1,
        taskIndex: 2,
        phase: "complete",
        heard: false,
        helped: false,
        retried: false,
        answered: false,
        flowerUnlocked: true,
      },
      records: [],
    });
    const restarted = move(completed.session, { type: "restart" });
    expect(restarted).toEqual({
      session: { ...createParkSession(true) },
      records: [],
    });
  });

  it("恢复严格校验结构，损坏数据回初始但保留有效的解锁状态", () => {
    expect(restoreParkSession(null)).toEqual(createParkSession());
    expect(restoreParkSession({ version: 2, flowerUnlocked: true })).toEqual(createParkSession(true));
    expect(restoreParkSession({
      version: 1,
      taskIndex: 0,
      phase: "side-quest",
      heard: false,
      helped: false,
      retried: false,
      answered: false,
      flowerUnlocked: true,
    })).toEqual(createParkSession(true));
    expect(restoreParkSession({
      version: 1,
      taskIndex: 9,
      phase: "complete",
      heard: false,
      helped: false,
      retried: false,
      answered: true,
      flowerUnlocked: true,
    })).toEqual(createParkSession(true));
    expect(restoreParkSession({
      version: 1,
      taskIndex: 0,
      phase: "quiz",
      heard: true,
      helped: "yes",
      retried: false,
      answered: false,
      flowerUnlocked: false,
    })).toEqual(createParkSession());
  });

  it("恢复时清除听音证据但不清除提示和错误重试状态", () => {
    const restored = restoreParkSession({
      version: 1,
      taskIndex: 1,
      phase: "quiz",
      heard: true,
      helped: true,
      retried: true,
      answered: false,
      flowerUnlocked: false,
    });
    expect(restored).toEqual({
      version: 1,
      taskIndex: 1,
      phase: "quiz",
      heard: false,
      helped: true,
      retried: true,
      answered: false,
      flowerUnlocked: false,
    });
    expect(move(restored, { type: "answer", id: "hua" })).toEqual({
      session: { ...restored, answered: true },
      records: [{ id: "hua", outcome: "assisted" }],
    });
  });
});
