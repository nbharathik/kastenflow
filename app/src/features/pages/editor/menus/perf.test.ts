// Timing guards for a long page, with bounds loose enough for a slow CI
// machine: they catch a slowdown of ten times, not of ten percent.

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();

const longPage = (blocks: number) =>
  Array.from({ length: blocks }, (_, i) => (i % 5 === 0 ? `## Heading ${i}` : `Paragraph ${i} with **bold** and [a link](https://example.com).`)).join("\n\n") + "\n";

describe("a page with many blocks", () => {
  it("opens 1000 blocks within 15 seconds and saves them back unchanged", () => {
    const body = longPage(1000);
    const started = performance.now();
    editor.open(body);
    const opened = performance.now() - started;
    expect(editor.save()).toBe(body);
    console.info(`perf: open 1000 blocks ${Math.round(opened)} ms`);
    expect(opened).toBeLessThan(15000);
  });

  it("takes 200 typed characters in the middle of it within 10 seconds", () => {
    editor.open(longPage(1000)).caret("Paragraph 501", true);
    const started = performance.now();
    editor.type("x".repeat(200));
    const typed = performance.now() - started;
    console.info(`perf: type 200 chars ${Math.round(typed)} ms`);
    expect(typed).toBeLessThan(10000);
  });
});
