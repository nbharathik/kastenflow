import { describe, expect, test } from "vitest";

import type { PropDef, TagSchema } from "../../lib/vault/types";
import { read } from "../widgets/model/read";
import { check, numberFrom, readAnswer, rest, TITLE, withAnswer, EMPTY, type Answer } from "./entry";
import { formsIn } from "./find";
import { fieldsOf, newFormLines, specOf } from "./spec";

const def = (key: string, type: string, options: string[] = []) => ({ key, type, options }) as unknown as PropDef;
const answer = (type: string, given: Answer, { required = false, options = [] as string[] } = {}) => {
  const got = readAnswer({ def: def("x", type, options), required }, given);
  return "problem" in got ? `! ${got.problem.text}` : got.value;
};

describe("one field", () => {
  test.each([
    ["1250.5", 1250.5],
    ["1,250.75", 1250.75],
    ["12,50", 12.5],
    ["1 250", 1250],
    ["-3", -3],
    ["1,2,3", null],
    ["twelve", null],
    ["", null],
  ])("the number %s", (text, value) => expect(numberFrom(text)).toBe(value));

  test("an empty one is no value, or asked for", () => {
    for (const type of ["text", "number", "date", "url", "select", "multi_select", "relation", "checkbox"]) {
      expect(answer(type, {})).toBeNull();
      expect(answer(type, {}, { required: true })).toMatch(/^! This has to be/);
    }
  });

  test("what cannot be read is said, with the words", () => {
    expect(answer("number", { value: "a few" })).toBe("! “a few” is no number");
    expect(answer("date", { text: "soonish" })).toMatch(/^! “soonish” is no day/);
    expect(answer("url", { value: "two words" })).toMatch(/no web address/);
    expect(answer("url", { value: "javascript:alert(1)" })).toMatch(/no web address/);
    expect(answer("select", { text: "Bean" }, { options: ["Been"] })).toMatch(/none of the choices/);
    expect(answer("multi_select", { value: ["Been"], text: "Bean" }, { options: ["Been"] })).toMatch(/“Bean”/);
    expect(answer("relation", { text: "Emm" })).toMatch(/Pick a page/);
  });

  test("a choice is taken as the tag writes it, a free one as typed", () => {
    expect(answer("select", { text: "read" }, { options: ["Read"] })).toBe("Read");
    expect(answer("multi_select", { value: ["A"], text: "b" }, { options: ["A", "B"] })).toEqual(["A", "B"]);
    expect(answer("multi_select", { value: ["A"], text: "new" })).toEqual(["A", "new"]);
  });
});

test("the problems stand in the order of the fields, the title first", () => {
  const fields = [
    { def: def("b", "number"), required: false },
    { def: def("a", "text"), required: true },
  ];
  expect([...check(fields, withAnswer(EMPTY, "b", { value: "x" })).problems.keys()]).toEqual([TITLE, "b", "a"]);
});

test("an answer to a property that is gone stays", () => {
  const entry = withAnswer(withAnswer({ title: "T", body: "", answers: {} }, "old", { value: "kept" }), "a", { value: "1" });
  expect(rest(entry, [{ def: def("a", "text"), required: false }])).toEqual({ title: "", body: "", answers: { old: { value: "kept" } } });
});

describe("the lines of a form", () => {
  const schema = { name: "book", path: "tags/book.yaml", views: [], color: null, properties: [def("Author", "text"), def("pages", "number"), def("score", "formula")] } as unknown as TagSchema;
  const spec = (lines: string) => specOf(read(lines).part!);

  test("say what is asked, in order, and what is gone", () => {
    const form = spec("form: New book\ntag: #book\nask: pages\nask: author (required)\nask: shelf\nask: score\nask: title\nbody: yes\nhelp: One each");
    expect(form).toMatchObject({ title: "New book", tag: "book", body: true, help: "One each" });
    const { fields, missing } = fieldsOf(form, schema);
    expect(fields.map((f) => [f.def.key, f.required])).toEqual([["pages", false], ["Author", true]]);
    expect(missing).toEqual(["shelf", "score"]);
  });

  test("of a new one ask for what the tag has, and are read without a word", () => {
    expect(newFormLines("book", schema)).toBe("form\ntag: book\nask: Author\nask: pages");
    expect(read(newFormLines("book", schema)).problems).toEqual([]);
    expect(newFormLines("odd", null)).toBe("form\ntag: odd\nbody: yes");
  });

  test("are found in a page, and only as a widget", () => {
    expect(formsIn("Hi\n\n```widget\nform\ntag: book\n```\n\n```widget\nclock\n```\n\n```yaml\nform\ntag: no\n```\n").map((f) => f.tag)).toEqual(["book"]);
  });
});
