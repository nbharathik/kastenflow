// The page hears of its text a moment after the last key, and now and then
// while somebody types on: what it has not heard of is gone if the app ends.

import { afterEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { hearChanges } from "./page-changes";

const editor = useTestEditor();

/** Types a letter every tenth of a second for so long. Answers what the page heard, and how much was typed by then. */
function typeFor(ms: number, takes = 0): { heard: string; typed: number }[] {
  const said: { heard: string; typed: number }[] = [];
  let typed = 0;
  editor.open("");
  vi.useFakeTimers();
  hearChanges(editor.view, (doc) => {
    said.push({ heard: doc.textContent, typed });
    if (takes) vi.spyOn(performance, "now").mockReturnValueOnce(performance.now() + takes);
  });
  for (let at = 0; at < ms; at += 100) {
    editor.type("a");
    typed++;
    vi.advanceTimersByTime(100);
  }
  return said;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the page hears of what is typed", () => {
  it("a moment after the last key", () => {
    expect(typeFor(1_000)).toEqual([]);
    const said = vi.fn();
    hearChanges(editor.view, (doc) => said(doc.textContent));
    vi.advanceTimersByTime(200);
    expect(said.mock.calls).toEqual([["a".repeat(10)]]);
  });

  it("every two seconds while somebody types on without a pause", () => {
    const said = typeFor(9_000);
    expect(said).toHaveLength(4);
    for (const { heard, typed } of said) expect(heard).toHaveLength(typed);
  });

  it("less often when a very long page takes its time to be written out", () => {
    expect(typeFor(9_000, 200).length).toBeLessThan(4);
  });
});
