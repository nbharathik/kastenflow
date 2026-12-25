// The cases the core is held to as well: what a line typed to keep means.

import { describe, expect, it } from "vitest";

import cases from "../../../fixtures/days/thoughts.json";
import { readThought, type ThoughtPart } from "./read-thought";

interface Case {
  text: string;
  now?: string;
  weekStart?: number;
  todo?: boolean;
  off?: string[];
  markdown: string;
  tags: string[];
  project: string | null;
  parts: string[];
}

const said = (part: ThoughtPart) => (part.kind === "when" ? `when ${part.day}${part.time ? ` ${part.time}` : ""}` : part.kind === "repeat" ? `repeat ${part.rule}` : part.kind);

describe("reading a thought", () => {
  it.each(cases.cases as Case[])("$text", ({ text, now = cases.now, weekStart, todo, off, ...means }) => {
    const { markdown, tags, project, parts } = readThought(text, { now: new Date(now), weekStart, projects: cases.projects, todo, off: new Set(off) });
    expect({ markdown, tags, project: project?.slug ?? null, parts: parts.map(said) }).toEqual(means);
  });

  it.each(Object.entries(cases.words))("knows %s as %s", (word, english) => {
    const written = (day: string) => readThought(`Call @${day}`, { now: new Date(cases.now) }).markdown;
    expect(written(word)).toBe(written(english));
    expect(written(word)).toMatch(/@2026-12-\d\d$/);
  });

  it("reads what it wrote the same way again", () => {
    for (const { text, now = cases.now, todo } of cases.cases as Case[]) {
      const options = { now: new Date(now), projects: cases.projects, todo };
      const once = readThought(text, options);
      if (once.todo) expect(readThought(once.markdown, options).markdown, text).toBe(once.markdown);
    }
  });
});
