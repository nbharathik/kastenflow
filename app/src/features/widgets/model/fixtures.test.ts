// The cases the core reads too: the same lines are the same parts, the same
// changes and the same sums on both sides.

import { describe, expect, test } from "vitest";

import changes from "../../../../../fixtures/widgets/change.json";
import names from "../../../../../fixtures/widgets/names.json";
import reads from "../../../../../fixtures/widgets/read.json";
import sums from "../../../../../fixtures/widgets/sums.json";
import { change } from "./change";
import { slug } from "./names";
import { read } from "./read";
import { evaluate } from "./sums";
import type { Changes, Part, Value } from "./types";

const bare = (part: Part): unknown => ({ kind: part.kind, title: part.title, settings: part.settings.map(({ key, value }) => [key, value]), parts: part.parts.map(bare) });

describe("read", () => {
  test.each(reads)("$name", ({ source, part, problems }) => {
    const found = read(source);
    expect(found.part && bare(found.part)).toEqual(part);
    expect(found.problems.map((problem) => problem.level)).toEqual(problems);
  });
});

describe("change", () => {
  test.each(changes)("$name", ({ source, path, changes: wanted, after }) => {
    expect(change(source, path, wanted as unknown as Changes)).toBe(after);
  });
});

describe("names", () => {
  test.each(names)("$title", ({ title, name }) => expect(slug(title)).toBe(name));
});

interface SumCase {
  formula: string;
  values: Record<string, Value>;
  columns: Record<string, Value[]>;
  today: string;
  value?: Value;
  problem?: boolean;
}

describe("sums", () => {
  test.each(sums as unknown as SumCase[])("$formula", ({ formula, values, columns, today, value, problem }) => {
    const found = evaluate(formula, { get: (name) => values[name], column: (table, column) => columns[`${table}.${column}`], today });
    if (problem) expect(found).toEqual({ problem: expect.stringMatching(/\S/) as string });
    else if (typeof value === "number") expect((found as { value: number }).value).toBeCloseTo(value, 9);
    else expect(found).toEqual({ value });
  });
});
