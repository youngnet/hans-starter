import { expect, it } from "vitest";
import { sceneIds, scenes, sceneTasks } from "./contracts";
import {
  createParkSession,
  restoreParkSession,
  transitionPark,
} from "./session";
import { createSnapshot, parseBackup } from "../domain/storage";
import { byId } from "../domain/curriculum";
import guides from "../data/guides.json";
it("drives all five journeys from scene data, with isolated checkpoints", () => {
  expect(sceneIds).toHaveLength(5);
  for (const [index, id] of sceneIds.entries()) {
    const tasks = sceneTasks(id),
      scene = scenes[id];
    expect(tasks.map((t) => byId.get(t.characterId)?.char).join("")).toBe(
      [
        "水花木",
        "猫狗羊马牛鱼",
        "米面果瓜杯勺",
        "门窗灯桌椅书",
        "春夏秋冬风雨雪",
      ][index],
    );
    expect(guides[scene.introGuide]).toBeTruthy();
    let session = transitionPark(
      createParkSession(),
      { type: "start" },
      id,
    ).session;
    for (const [i, t] of tasks.entries()) {
      expect(guides[t.guide]).toBeTruthy();
      expect(scene.objects[t.source]).toBeTruthy();
      expect(scene.targets[t.target]).toBeTruthy();
      expect(session.taskIndex).toBe(i);
      const acted = transitionPark(
        session,
        { type: "act", action: t.action },
        id,
      );
      expect(acted.records).toEqual([
        { id: t.characterId, outcome: "exposure" },
      ]);
      session = transitionPark(acted.session, { type: "quiz" }, id).session;
      session = transitionPark(session, { type: "heard" }, id).session;
      const snap = createSnapshot();
      snap.scenes[id] = session;
      expect(parseBackup(JSON.stringify(snap))?.scenes[id]).toEqual({
        ...session,
        heard: false,
      });
      const answer = transitionPark(
        session,
        { type: "answer", id: t.characterId },
        id,
      );
      expect(answer.records[0].outcome).toBe("independent");
      session = transitionPark(answer.session, { type: "next" }, id).session;
    }
    expect(session.phase).toBe("reward");
    expect(
      restoreParkSession({ ...session, taskIndex: tasks.length }, id).phase,
    ).toBe("intro");
    expect(transitionPark(session, { type: "claim" }, id).session.phase).toBe(
      "complete",
    );
  }
});
