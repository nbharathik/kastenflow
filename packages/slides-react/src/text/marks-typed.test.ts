// @vitest-environment node
// Markdown habits: what a closing mark, a heading's sign and a list's marker in a list do as they are typed.

import type { Text, Theme } from "@kasten-slides/wasm";
import { beforeAll, describe, expect, it } from "vitest";

import { ALL_ON } from "./prefs.ts";
import { type Rig, rig, textOf } from "./test-state.ts";
import { themeNamed } from "./test-support.ts";
import { typed } from "./typography.ts";

let light: Rig;
beforeAll(async () => {
  const theme: Theme = await themeNamed("Light");
  light = rig(theme, "body");
});

const text = (words: string, extra: Partial<Text["paragraphs"][number]> = {}): Text => ({ paragraphs: [{ runs: [{ t: words }], ...extra }] });

/** The words after `char` is typed at their end; as they were with it when nothing took it. */
function type(words: Text, char: string): Text["paragraphs"][number] {
  let state = light.state(words, [0, words.paragraphs[0]!.runs[0]!.t.length]);
  const taken = typed(state, state.selection.from, state.selection.from, char, ALL_ON, (tr) => (state = state.apply(tr)), ["title", "subtitle", "quote"]);
  if (!taken) state = state.apply(state.tr.insertText(char));
  return textOf(state, words).paragraphs[0]!;
}

describe("marks around words", () => {
  it.each([
    ["say **no*", "*", { t: "no", b: true }],
    ["say *no", "*", { t: "no", i: true }],
    ["say ~~no~", "~", { t: "no", s: true }],
    ["say `no", "`", { t: "no", code: true }],
  ])("%s and %s", (words, char, run) => {
    expect(type(text(words), char).runs).toEqual([{ t: "say " }, run]);
  });

  it.each([["2*3", "*"], ["a *", "*"], ["a **b", "*"], ["a ** b *", "*"]])("leaves %s%s as it is typed", (words, char) => {
    expect(type(text(words), char).runs).toEqual([{ t: words + char }]);
  });
});

describe("signs at the start of a line", () => {
  it("sets a heading and a quote", () => {
    expect(type(text("#"), " ").style).toBe("title");
    expect(type(text(">", { list: "bullet" }), " ")).toMatchObject({ style: "quote", runs: [{ t: "" }] });
    expect(type(text(">", { list: "bullet" }), " ").list ?? null).toBeNull();
  });

  it("does not leave a list's marker in the words of a slot that makes items", () => {
    expect(type(text("-", { list: "bullet" }), " ")).toMatchObject({ list: "bullet", runs: [{ t: "" }] });
    expect(type(text("1.", { list: "bullet" }), " ")).toMatchObject({ list: "number", runs: [{ t: "" }] });
  });
});
