import type { TalkSlide } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { fromTheTop, picturesOf } from "./pictures";

const slide = (...shows: string[]) => ({ shows }) as TalkSlide;
const named = (block: string, from = "library/a.md") => fromTheTop([slide(block)], from)[0]!.shows[0];

describe("fromTheTop", () => {
  it("names a picture from the vault's top, as a deck does", () => {
    expect(named("![A swing](../assets/swing.animation.svg)")).toBe("![A swing](<assets/swing.animation.svg>)");
    expect(named('![x](<../../assets/my swing.png> "Title")', "projects/clock/a.md")).toBe('![x](<assets/my swing.png> "Title")');
    expect(named("![x](near%20by.png)")).toBe("![x](<library/near by.png>)");
    expect(picturesOf(fromTheTop([slide("Text ![a](../assets/a.png) and ![b](../assets/b.png)")], "library/a.md")[0]!)).toEqual(["assets/a.png", "assets/b.png"]);
  });

  it("leaves what is named from the top, on the web, outside the vault or in a code block, and slides without pictures as they are", () => {
    for (const block of ["![x](assets/a.png)", "![x](https://example.org/a.png)", "![x](../../a.png)", "```md\n![x](../assets/a.png)\n```"]) expect(named(block)).toBe(block);
    const plain = slide("Words");
    expect(fromTheTop([plain], "library/a.md")[0]).toBe(plain);
  });
});
