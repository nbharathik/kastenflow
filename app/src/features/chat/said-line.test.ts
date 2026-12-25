import { describe, expect, it } from "vitest";

import { lineWith, plainLine, saidIn } from "./said-line";

describe("the line in which words were said", () => {
  it("is one line, cut around the first place they stand", () => {
    const text = `${"a ".repeat(60)}\nthe Vector\n clock ${"b ".repeat(80)}`;
    const line = lineWith([text], "vector clock")!;
    expect(line).toMatch(/^….*the Vector clock b .*…$/);
    expect(line.length).toBeLessThan(140);
    expect(lineWith(["Short words"], "SHORT")).toBe("Short words");
    expect(lineWith(["Short words"], "long")).toBeNull();
    expect(lineWith(["Short words"], "  ")).toBeNull();
  });

  it("is looked for in what was asked and answered, not in the steps between", () => {
    const messages = [{ role: "user", text: "Where?" }, { role: "assistant", parts: [{ kind: "tool", text: "hidden" }, { kind: "text", text: "Here." }] }, null];
    expect(saidIn(messages)).toEqual(["Where?", "Here."]);
  });

  it("is shown without the marks of an answer, also where the cut went through one", () => {
    expect(plainLine("…*, so **no** `AI` answers. ### In the [[Plan]]…")).toBe("…, so no AI answers. In the Plan…");
    expect(plainLine("C# and 3 * 4 are #1")).toBe("C# and 3 * 4 are #1");
  });
});
