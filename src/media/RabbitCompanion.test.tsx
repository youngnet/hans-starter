import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import RabbitCompanion, { RabbitOutfit } from "./RabbitCompanion";
import { existsSync } from "node:fs";

afterEach(cleanup);

describe("RabbitCompanion", () => {
  it("减少动效时仍显示完整水彩角色", () => {
    const { container } = render(
      <RabbitCompanion mood="happy" reducedMotion />,
    );
    const root = container.firstElementChild as HTMLElement;

    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(root.getAttribute("data-mood")).toBe("happy");
    expect(root.getAttribute("data-reduced-motion")).toBe("true");
    const art = root.querySelector("img")!;
    expect(art?.getAttribute("alt")).toBe("");
    expect(existsSync("public" + art.getAttribute("src"))).toBe(true);
  });

  it.each(["idle", "walk", "happy", "think", "pour", "wave"] as const)(
    "exposes the %s mood and stays static when paused",
    (mood) => {
      const { container } = render(
        <RabbitCompanion mood={mood} paused reducedMotion />,
      );
      const root = container.firstElementChild as HTMLElement;
      expect(root.getAttribute("data-mood")).toBe(mood);
      expect(root.getAttribute("data-paused")).toBe("true");
      expect(root.querySelector("img")).not.toBeNull();
    },
  );
});

it.each(["idle", "walk", "happy", "think", "pour", "wave"] as const)(
  "在 %s 姿势上同时穿戴三件配饰，试穿只影响当前小兔",
  (mood) => {
    const { container } = render(
      <RabbitOutfit.Provider
        value={{ head: "straw", neck: "scarf", held: "lens" }}
      >
        <RabbitCompanion mood={mood} />
        <RabbitCompanion mood={mood} preview={{ head: "chef" }} />
      </RabbitOutfit.Provider>,
    );
    expect(
      Array.from(
        container.firstElementChild!.querySelectorAll("[data-accessory]"),
        (el) => el.getAttribute("data-accessory"),
      ).sort(),
    ).toEqual(["lens", "scarf", "straw"]);
    expect(
      container.lastElementChild!.querySelectorAll("[data-accessory]"),
    ).toHaveLength(1);
    expect(
      container.lastElementChild!.querySelector("[data-accessory=chef]"),
    ).toBeTruthy();
  },
);

it.each(["idle", "walk", "happy", "think", "pour", "wave"] as const)(
  "%s 的头饰和头部、握柄和前爪分别使用同一关节，风车只有叶片自转",
  (mood) => {
    const { container } = render(
      <RabbitCompanion
        mood={mood}
        preview={{ head: "crown", neck: "cape", held: "pinwheel" }}
      />,
    );
    const bone = (name: string) =>
      container.querySelector(`[data-bone="${name}"]`)!;
    const item = (name: string) =>
      container.querySelector(`[data-accessory="${name}"]`)!;
    expect(bone("head").contains(item("crown"))).toBe(true);
    expect(bone("head").querySelector(".rabbit-head")).toBeTruthy();
    expect(bone("body").contains(item("cape"))).toBe(true);
    expect(bone("head").contains(item("cape"))).toBe(false);
    expect(bone("arm").contains(bone("grip"))).toBe(true);
    expect(bone("grip").contains(item("pinwheel"))).toBe(true);
    expect(bone("grip").querySelector(".rabbit-paw")).toBeTruthy();
    expect(item("pinwheel").querySelectorAll("image")).toHaveLength(2);
    expect(
      item("pinwheel").querySelectorAll(".rabbit-wheel image"),
    ).toHaveLength(1);
  },
);
