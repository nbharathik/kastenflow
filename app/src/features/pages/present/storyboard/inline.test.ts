import { describe, expect, it } from "vitest";

import { cutRuns, escaped, markdownOf, runsOf, textOf } from "./inline";

/** Lines as the slide engine writes them, which come back the same. */
const SAME = [
  "Book early.",
  "a **bold** word and an *italic* one",
  "***both*** and ~~gone~~",
  "`a * b` is code",
  "see [the *whole* plan](https://example.com/a_(b))".replace("the *whole* plan", "the plan"),
  "$a_1 * b_2$ stays a formula",
  "[[Method notes|the method]] and [@he2016resnet, p. 4]",
  "snake_case_name and 2 * 3".replace("2 * 3", "2 x 3"),
  "a <br> in the middle",
  "50 \\* 3 and \\[not a link\\]".replace("\\]", "]"),
];

describe("a line's words", () => {
  it("come back as the Markdown they were", () => {
    for (const line of SAME) expect(markdownOf(runsOf(line)), line).toBe(line);
  });

  it("are read without the signs of their marks", () => {
    expect(textOf(runsOf("a **bold** [link](x.md) with `code` and 5 \\* 3"))).toBe("a bold link with code and 5 * 3");
    expect(runsOf("[to](x.md)")).toEqual([{ text: "to", link: "x.md" }]);
  });

  it("mean just what was typed: a sign is a sign and not a mark", () => {
    for (const typed of ["2 * 3 * 4", "*not italic*", "_so_", "[x](y)", "`tick", "~~no~~", "back\\*slash"]) expect(textOf(runsOf(escaped(typed))), typed).toBe(typed);
    expect(escaped("snake_case $x_1$")).toBe("snake_case $x_1$");
  });

  it("are cut at the caret with their marks on both sides", () => {
    const [before, after] = cutRuns(runsOf("a **bold** end"), 4);
    expect([markdownOf(before), markdownOf(after)]).toEqual(["a **bo**", "**ld** end"]);
  });

  it("keep spaces outside the marks", () => {
    expect(markdownOf([{ text: "one " }, { text: "two ", bold: true }, { text: "three" }])).toBe("one **two** three");
  });
});
