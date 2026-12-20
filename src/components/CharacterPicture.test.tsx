import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CharacterPicture } from "./CharacterPicture";
import { characters, pictureCharacters } from "../data/content";

describe("CharacterPicture", () => {
  it("完整300字的图片入口都能渲染，新增字不出现空白提示", () => {
    for (const item of characters) {
      const view = render(<CharacterPicture item={item} />);
      expect(view.container.querySelector("svg"), item.char).toBeTruthy();
      expect(view.container.textContent, item.char).not.toMatch(
        /\p{Extended_Pictographic}/u,
      );
      if (item.theme === "numbers")
        expect(view.container.querySelectorAll("image").length).toBe(
          "一二三四五六七八九十".indexOf(item.char) + 1,
        );
      else if (item.theme !== "opposites")
        expect(
          view.container.querySelector("image")?.getAttribute("href"),
        ).toBe("/assets/pictures/" + item.id + ".webp");
      view.unmount();
    }
  });

  it("全部配对字使用独立且不含答案文字的共用插画", () => {
    const pictures = new Set<string>();
    for (const item of pictureCharacters) {
      const view = render(<CharacterPicture item={item} />);
      const svg = view.container.querySelector("svg");
      expect(svg, item.char).toBeTruthy();
      expect(svg?.getAttribute("aria-hidden"), item.char).toBe("true");
      expect(view.container.textContent, item.char).toBe("");
      expect(svg?.querySelector("text, title"), item.char).toBeNull();
      pictures.add(svg?.innerHTML ?? "");
      view.unmount();
    }
    expect(pictures.size).toBe(pictureCharacters.length);
  });
});
