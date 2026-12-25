import { describe, expect, it } from "vitest";

import { LONGEST, sentencesIn, spoken } from "./sentence-split";

const cut = (text: string, lang = "en") => sentencesIn(text, lang).map((s) => text.slice(s.from, s.to));

describe("cutting text into sentences", () => {
  it("cuts at the end of each, without the space between", () => {
    expect(cut("One thing.  Is it two? Yes!")).toEqual(["One thing.", "Is it two?", "Yes!"]);
  });

  it("goes on after an abbreviation and an initial", () => {
    expect(cut("Dr. Smith met J. Doe. They talked, e.g. About tea.")).toEqual(["Dr. Smith met J. Doe.", "They talked, e.g. About tea."]);
    expect(cut("Das gilt z. B. Für Tee. Ja.", "de")).toEqual(["Das gilt z. B. Für Tee.", "Ja."]);
  });

  it("knows the full stop of other scripts", () => {
    expect(cut("今日は晴れです。散歩に行きます。", "ja")).toEqual(["今日は晴れです。", "散歩に行きます。"]);
  });

  it("cuts a very long sentence at a clause or a word, and loses none of it", () => {
    const long = `${"many words, ".repeat(60)}end.`;
    const parts = cut(long);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => p.length <= LONGEST)).toBe(true);
    expect(parts.join(" ")).toBe(long);
    expect(cut("x".repeat(LONGEST + 5)).join("")).toHaveLength(LONGEST + 5);
  });

  it("leaves out what has nothing to say", () => {
    expect(cut(" … — ")).toEqual([]);
  });

  it("says a web address by its site", () => {
    expect(spoken("See https://www.example.com/a/b?c=1, then")).toBe("See example.com then");
    expect(spoken("(https://example.com/a)")).toBe("(example.com)");
  });
});
