import { describe, expect, it } from "vitest";

import { sectionOf } from "./sections";

const NOTE = ["Intro line.", "", "## Plan", "", "Book the guesthouse.", "", "### Day one", "", "The old temple.", "", "```sh", "# not a heading", "```", "", "## Budget", "", "About 1200.", ""].join("\n");

describe("sections", () => {
  it("takes a heading down to the next one at its level or above", () => {
    expect(sectionOf(NOTE, "plan")).toBe(["## Plan", "", "Book the guesthouse.", "", "### Day one", "", "The old temple.", "", "```sh", "# not a heading", "```"].join("\n"));
    expect(sectionOf(NOTE, "Day one")).toBe(["### Day one", "", "The old temple.", "", "```sh", "# not a heading", "```"].join("\n"));
    expect(sectionOf(NOTE, "Budget")).toBe("## Budget\n\nAbout 1200.");
  });

  it("finds nothing for a missing heading or one inside code", () => {
    expect(sectionOf(NOTE, "Hotels")).toBeNull();
    expect(sectionOf(NOTE, "not a heading")).toBeNull();
  });

  it("reads closing hashes and CRLF files", () => {
    expect(sectionOf("# Title ##\r\nText\r\n", "title")).toBe("# Title ##\nText");
  });

  it("takes one block for a name, without the name", () => {
    const page = [
      "First words",
      "over two lines ^para",
      "",
      "1. one",
      "   - sub",
      "     more ^sub",
      "",
      "     ```",
      "     x ^code",
      "     ```",
      "   - other",
      "2. two ^two",
      "   - in two",
      "",
      "^list",
      "",
      "```md",
      "Not ^this",
      "",
      "^nor-this",
      "```",
      "",
      "^fence",
      "",
      "| a | b |",
      "| - | - |",
      "| 1 | 2 |",
      "",
      "^table",
      "",
      "> [!tip] Look",
      "> Here ^inner",
      "",
      "^call",
      "",
      "<details>",
      "<summary>More</summary>",
      "",
      "Hidden",
      "",
      "</details>",
      "",
      "^fold",
      "",
      "## Plan ^plan",
      "",
      "Under it.",
      "",
      "## Next",
    ].join("\n");
    expect(sectionOf(page, "^para")).toBe("First words\nover two lines");
    expect(sectionOf(page, "^SUB")).toBe("- sub\n  more\n\n  ```\n  x ^code\n  ```");
    expect(sectionOf(page, "^two")).toBe("2. two\n   - in two");
    expect(sectionOf(page, "^list")).toMatch(/^1\. one[^]*- in two$/);
    expect(sectionOf(page, "^fence")).toBe("```md\nNot ^this\n\n^nor-this\n```");
    expect(sectionOf(page, "^table")).toBe("| a | b |\n| - | - |\n| 1 | 2 |");
    expect(sectionOf(page, "^inner")).toBe("> [!tip] Look\n> Here");
    expect(sectionOf(page, "^call")).toBe("> [!tip] Look\n> Here ^inner");
    expect(sectionOf(page, "^fold")).toBe("<details>\n<summary>More</summary>\n\nHidden\n\n</details>");
    expect(sectionOf(page, "^plan")).toBe("## Plan\n\nUnder it.");
    expect(sectionOf(page, "Plan")).toBe("## Plan\n\nUnder it.");
    for (const none of ["^this", "^nor-this", "^code", "^gone"]) expect(sectionOf(page, none)).toBeNull();
  });
});
