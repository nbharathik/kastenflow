// The cases the core is held to as well: the newest line under "Updates", and
// the page after one is added.

import { describe, expect, it } from "vitest";

import cases from "../../../../../fixtures/projects/standing.json";
import { addStanding, checkStanding, newestStanding } from "./project-standing";

describe("how a project stands", () => {
  it.each(cases.read)("reads the newest line: $why", ({ body, standing }) => expect(newestStanding(body)).toEqual(standing));

  it.each(cases.add)("adds a line: $why", ({ body, state, text, after }) => expect(addStanding(body, checkStanding({ state, text }), "2026-10-08", body.includes("\r\n") ? "\r\n" : "\n")).toBe(after));

  it.each(cases.refused)("refuses: $why", ({ body, state, text }) => expect(() => addStanding(body, checkStanding({ state, text }), "2026-10-08", "\n")).toThrow());

  it("takes one sentence, not a page", () => {
    expect(checkStanding({ state: "Stuck", text: "é".repeat(300) }).text).toHaveLength(300);
    expect(() => checkStanding({ state: "Stuck", text: "é".repeat(301) })).toThrow("too long");
  });
});
