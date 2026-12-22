import { expect, it } from "vitest";
import {
  accessories,
  type AccessoryId,
  type Wardrobe,
} from "../../domain/garden";
import { mount } from "./equipment";
import { fits } from "./rig";
import { initialSession, transitionWardrobe } from "./session";

const wardrobe: Wardrobe = {
  unlocked: ["straw", "wreath"],
  equipped: { head: "straw" },
};

it("跨栏的迟到选择无效，试戴后换成已有头饰只提交新装备", () => {
  const choose = (session: typeof initialSession, id: AccessoryId) =>
    transitionWardrobe(
      session,
      { type: "choose", item: accessories.find((item) => item.id === id)! },
      wardrobe,
    );
  const preview = choose(initialSession, "crown");
  expect(preview.toggle).toBeUndefined();
  expect(choose(preview.session, "cape")).toEqual({ session: preview.session });
  const equipped = choose(preview.session, "wreath");
  expect(equipped.toggle).toBe("wreath");
  expect(equipped.session.trials).toEqual({});
  expect(preview.session.trials).toEqual({ head: "crown" });
  expect(wardrobe.equipped).toEqual({ head: "straw" });
});

it("每个姿势的装备都使用对应角色挂点，错栏的装备不渲染", () => {
  for (const fit of Object.values(fits)) {
    for (const { id, slot } of accessories) {
      const gear = mount({ [slot]: id }, slot, fit)!;
      const anchor =
        slot === "head"
          ? fit.brow
          : slot === "held"
            ? fit.grip
            : id === "bag"
              ? fit.star
              : id === "flower"
                ? fit.pin
                : fit.collar;
      expect(gear.at.slice(0, 2)).toEqual(anchor.slice(0, 2));
      expect(gear.item.id).toBe(id);
      for (const { draw, crop } of gear.sprites) {
        expect(draw[2]).toBeGreaterThan(0);
        expect(draw[3]).toBeGreaterThan(0);
        if (crop) {
          expect(crop[0] + crop[2]).toBeLessThanOrEqual(313.5);
          expect(crop[1] + crop[3]).toBeLessThanOrEqual(313.5);
        }
      }
    }
    expect(mount({ neck: "crown" }, "neck", fit)).toBeUndefined();
  }
});
