// The blocks a page offers to link to, and the preview's way to name one.

import { describe, expect, it } from "vitest";

import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { MemoryVault } from "../preview/memory-vault";
import { nameLine } from "../preview/name-line";
import { choicesIn } from "./block-links";

const BODY = "# Trip\n\nBook **the** [[Hotels|hotel]]\nsoon ^book\n\n- [ ] pack\n  - tent\n\n^all\n\n```js\nrun()\n```\n\n> [!tip] Look\n\n| a | b |\n| - | - |\n\n---\n\n<details>\n<summary>More</summary>\n\nHidden\n\n</details>\n";

describe("the blocks of a page", () => {
  it("are listed by their words, with the names they have", () => {
    expect(choicesIn(BODY)).toEqual([
      { line: 0, name: null, words: "Trip" },
      { line: 2, name: "book", words: "Book the hotel soon" },
      { line: 5, name: null, words: "pack" },
      { line: 6, name: null, words: "tent" },
      { line: 10, name: null, words: "run()" },
      { line: 14, name: null, words: "Look" },
      { line: 16, name: null, words: "a · b" },
      { line: 21, name: null, words: "More" },
      { line: 24, name: null, words: "Hidden" },
    ]);
  });

  it("get a name in the preview where the core puts it, and not when the page changed", async () => {
    const at = (body: string, line: number) => {
      const { body: now, name } = nameLine(body, line);
      return now.replaceAll(name, "NAME");
    };
    expect(at("One\ntwo\n\nThree\n", 0)).toBe("One\ntwo ^NAME\n\nThree\n");
    expect(at("- a\n  more\n  - b\n- c\n", 0)).toBe("- a\n  more ^NAME\n  - b\n- c\n");
    expect(at("> q\r\n", 0)).toBe("> q\r\n\r\n^NAME\r\n");
    expect(nameLine(BODY, 2)).toEqual({ body: BODY, name: "book" });
    const vault = new MemoryVault({ "library/a.md": "---\ntitle: A\n---\nOne\n" });
    const { hash } = await vault.read("library/a.md");
    const { name, note } = await vault.nameBlock("library/a.md", hash, 0);
    expect(splitFrontmatter(note.text).body).toBe(`One ^${name}\n`);
    await expect(vault.nameBlock("library/a.md", "old", 0)).rejects.toThrow(/changed since/);
  });
});
