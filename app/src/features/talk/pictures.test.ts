import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { loadSlides, pageBlocks, type TalkSlide } from "@kasten-slides/wasm";
import { beforeAll, describe, expect, it } from "vitest";

import { fromTheTop, picturesOf } from "./pictures";

beforeAll(async () => loadSlides(await readFile(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm"))));

const slide = (...shows: string[]) => ({ shows }) as TalkSlide;
const named = (block: string, from = "library/a.md") => fromTheTop([slide(block)], from)[0]!.shows[0];

describe("fromTheTop", () => {
  it("names a picture from the vault's top, as a deck does", () => {
    expect(named("![A swing](../assets/swing.animation.svg)")).toBe("![A swing](<assets/swing.animation.svg>)");
    expect(named('![x](<../../assets/my swing.png> "Title")', "projects/clock/a.md")).toBe('![x](<assets/my swing.png> "Title")');
    expect(named("![x](near%20by.png)")).toBe("![x](<library/near by.png>)");
    expect(named("![Figure [1]](../assets/a_(1).png) here")).toBe("![Figure [1]](<assets/a_(1).png>) here");
    expect(named("![x](../assets/a\\(1\\).png)")).toBe("![x](<assets/a(1).png>)");
    expect(named("![x](assets/a%20b.png)")).toBe("![x](<assets/a b.png>)");
    expect(picturesOf(fromTheTop([slide("Text ![a](../assets/a.png) and ![b](../assets/b.png)")], "library/a.md")[0]!)).toEqual(["assets/a.png", "assets/b.png"]);
  });

  it("reads a picture's name in double brackets as the picture in assets/, or where its folder is", () => {
    expect(named("![[My photo.PNG|300]]")).toBe("![](<assets/My photo.PNG>)");
    expect(named("![[projects/trip/plan.png|The plan]]")).toBe("![The plan](<projects/trip/plan.png>)");
    expect(named("![[../assets/plan.png]]")).toBe("![](<assets/plan.png>)");
    for (const block of ["![[Trip plan]]", "![[paper.pdf]]", "[[photo.png]]"]) expect(named(block)).toBe(block);
  });

  it("names a picture as the slide that is made does, a % in its name as well", () => {
    for (const [block, path] of [["![[100%.png]]", "assets/100%.png"], ["![x](../assets/a%2520b.png)", "assets/a%20b.png"], ["![x](../assets/100%.png)", "assets/100%.png"]] as const) {
      const made = fromTheTop([slide(block)], "library/a.md")[0]!;
      expect(picturesOf(made), block).toEqual([path]);
      expect(pageBlocks(made.shows[0]!), block).toMatchObject([{ type: "image", src: path }]);
    }
  });

  it("leaves what is named from the top, on the web, outside the vault or in a code block, and slides without pictures as they are", () => {
    for (const block of ["![x](assets/a.png)", "![x](https://example.org/a.png)", "![x](../../a.png)", "```md\n![x](../assets/a.png)\n```"]) expect(named(block)).toBe(block);
    const plain = slide("Words");
    expect(fromTheTop([plain], "library/a.md")[0]).toBe(plain);
  });
});
