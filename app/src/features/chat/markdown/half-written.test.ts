// What is half written at the end of an answer waits; the rest is left alone.

import { describe, expect, it } from "vitest";

import { wholeText } from "./half-written";

describe("the end of an answer being written", () => {
  it("holds a link back until it is whole", () => {
    for (const half of ["[", "[the pl", "[the plan]", "[the plan](https://exa", "[[Hotel", "[[Hotel ideas]", "![a map](x"]) expect(wholeText(`See ${half}`)).toBe("See ");
    expect(wholeText("See [the plan](https://example.org)")).toBe("See [the plan](https://example.org)");
    expect(wholeText("See [[Hotel ideas]] and")).toBe("See [[Hotel ideas]] and");
  });

  it("holds marks back that nothing follows yet", () => {
    expect(wholeText("One\n##")).toBe("One\n");
    expect(wholeText("One\n-")).toBe("One\n");
    expect(wholeText("It is **")).toBe("It is ");
    for (const half of ["*", "**so", "**so i", "**so is*", "`co"]) expect(wholeText(`It is ${half}`)).toBe("It is ");
    for (const whole of ["It is **so**", "It is **so** and", "It is `code`", "2 * 3 is 6", "snake_case"]) expect(wholeText(whole)).toBe(whole);
  });

  it("leaves code, other lines and long words with a bracket as they are", () => {
    expect(wholeText("```\na[")).toBe("```\na[");
    expect(wholeText("a [b\nc")).toBe("a [b\nc");
    const long = `[${"word ".repeat(60)}`;
    expect(wholeText(long)).toBe(long);
  });
});
