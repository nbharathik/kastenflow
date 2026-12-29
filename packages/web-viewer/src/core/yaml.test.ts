import { describe, expect, it } from "vitest";

import { extract } from "./extract";
import { splitNote } from "./frontmatter";
import { parseYaml } from "./yaml";

const read = (text: string): unknown => JSON.parse(JSON.stringify(parseYaml(text)));
/** Milliseconds `work` takes. */
const time = (work: () => void) => {
  const from = performance.now();
  work();
  return performance.now() - from;
};

describe("values over several lines", () => {
  it("are read to where they close, and no further", () => {
    expect(read("a: [one,\n  two,\n\n  'th''ree']\nb: 1")).toEqual({ a: ["one", "two", "th'ree"], b: "1" });
    expect(read('a: "one\n  two\\\n  \\u00e9" # said\nb: {c: 1,\nd: [2,\n3]}\ne: x')).toEqual({ a: "one two é", b: { c: "1", d: ["2", "3"] }, e: "x" });
    expect(read("- [a,\n  b]\n- 'c\n  d'\n- e")).toEqual([["a", "b"], "c d", "e"]);
    expect(read("a: 'one'\nb: ''\nc: []")).toEqual({ a: "one", b: "", c: [] });
    expect(read("a: [http:\n  //x]")).toEqual({ a: ["http: //x"] });
  });

  it("that never close, or hold something after their end, make it no YAML", () => {
    for (const text of ["a: [one\nb: 2", 'a: "one\nb: 2', "a: 'one\nb: 2", "a: {b: 1\nc: 2", "a: [one] two\nb: ]", "a: 'one' two\nb: '"]) expect(() => parseYaml(text), text).toThrow();
  });

  it("take no longer for each line there is", () => {
    const lines = "name: value of it\n".repeat(20_000);
    for (const open of ["[", "{", '"', "'", "[[", '["a", ']) expect(time(() => expect(() => parseYaml(`a: ${open}\n${lines}`)).toThrow()), open).toBeLessThan(1000);
    expect(time(() => parseYaml(`a: [\n${"one,\n".repeat(20_000)}]`))).toBeLessThan(1000);
    expect(time(() => parseYaml("a: [one,\n  two]\nb:\n  - 'c\n    d'\n".repeat(10_000)))).toBeLessThan(1000);
  });
});

it("a block of properties larger than any person's is not read, and the text after it is", () => {
  const { front, body } = splitNote(`---\ntitle: x\n${"a: b\n".repeat(200_000)}---\nText\n`);
  expect([front, body]).toEqual([{}, "Text\n"]);
});

it("a heading of any length is read at once", () => {
  expect(time(() => extract(`# ${"#".repeat(200_000)}x\n`, ""))).toBeLessThan(500);
});
