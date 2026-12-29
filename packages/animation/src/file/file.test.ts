import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { type AnimationEdit, type AnimationSettings, cleanStill, drawnFrom, editAnimation, readAnimation, stillIsFresh, writeAnimation } from "./index";

// The same files and cases as the vault's own reader is held to (`crates/kasten-core/tests/core/animations.rs`).
const FOLDER = join(import.meta.dirname, "../../../../fixtures/animations");
const file = (name: string): string => readFileSync(join(FOLDER, name), "utf8");
interface Cases {
  new: { name: string; settings: AnimationSettings; code: string; still?: string; gives: string }[];
  read: { name: string; file: string; settings: AnimationSettings; code: string; still: string; width: number; height: number }[];
  edits: { name: string; file: string; edit: AnimationEdit; gives: string }[];
  refused: string[];
  refusedEdits: { name: string; file: string; edit: AnimationEdit }[];
  stills: { name: string; still: string; gives: string }[];
}
const cases = JSON.parse(file("cases.json")) as Cases;

describe("an animation's file", () => {
  it.each(cases.new)("is written: $name", ({ settings, code, still, gives }) => {
    expect(writeAnimation({ settings, code, still })).toBe(file(gives));
  });
  it.each(cases.read)("is read: $name", ({ file: name, settings, code, still, width, height }) => {
    expect(readAnimation(file(name))).toEqual({ settings, code, still, width, height });
  });
  it("is as fresh with the source of a table as without it", async () => {
    const read = readAnimation(file("from-page.animation.svg"));
    expect(await stillIsFresh(read)).toBe(true);
    const inputs = read.settings.inputs!.map(({ from: _, ...input }) => input);
    expect(await drawnFrom({ ...read, settings: { ...read.settings, inputs } })).toBe(await drawnFrom(read));
  });
  it.each(cases.edits)("is changed: $name", ({ file: name, edit, gives }) => {
    expect(editAnimation(file(name), edit)).toBe(file(gives));
  });
  it.each(cases.refused)("is refused: %s", (name) => {
    expect(() => readAnimation(file(name))).toThrow();
  });
  it.each(cases.refusedEdits)("refuses a change: $name", ({ file: name, edit }) => {
    expect(() => editAnimation(file(name), edit)).toThrow();
  });
  it.each(cases.stills)("cleans a still: $name", ({ still, gives }) => {
    expect(cleanStill(still).replace(/<(\w+)([^<>]*)><\/\1>/g, "<$1$2/>")).toBe(gives.replace(/<(\w+)([^<>]*)><\/\1>/g, "<$1$2/>"));
  });
});

describe("the ready examples", () => {
  const folder = join(import.meta.dirname, "../../gallery");
  const names = readdirSync(folder).filter((name) => name.endsWith(".animation.svg"));
  it("are whole: read and written again they are the same, and each still is the program's own", async () => {
    expect(names.length).toBeGreaterThanOrEqual(16);
    for (const name of names) {
      const text = readFileSync(join(folder, name), "utf8");
      const animation = readAnimation(text);
      expect(writeAnimation(animation), name).toBe(text);
      expect(animation.settings.description, name).toBeTruthy();
      expect(await stillIsFresh(animation), name).toBe(true);
      expect(animation.settings.still?.of, name).toBe(await drawnFrom(animation));
    }
  });
});
