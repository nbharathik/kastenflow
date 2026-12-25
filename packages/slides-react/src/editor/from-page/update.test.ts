import type { Element } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { type FakePages, withPages } from "../../pages/fake-pages.ts";
import { standingOf, updateFromPages } from "../../pages/insert.ts";
import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { applyReview, reviewSources } from "../sources/review.ts";
import { putBlocks } from "./put.ts";
import { blockNow, updateOperations } from "./update.ts";

const PATH = "plan.md";
type TextElement = Extract<Element, { type: "text" }>;

async function made(markdown: string): Promise<{ session: EditorSession; pages: FakePages; now(): Element }> {
  const host = new MemoryHost();
  const pages = withPages(host, [{ path: PATH, title: "Plan", markdown }]);
  const session = new EditorSession(await newDeck(), host, { saveDelay: 60_000, onError: (message) => expect.fail(message) });
  session.slides.add({ layout: "title-body" });
  const [id] = await putBlocks(session, { page: PATH, markdown });
  return { session, pages, now: () => session.slide.elements.find((element) => element.id === id) as Element };
}

const lines = (element: Element): string[] => (element as TextElement).text.paragraphs.map((p) => p.runs.map((run) => run.t).join(""));

describe("bringing blocks up to date", () => {
  it("is one undo, and keeps the place, the size and what was formatted by hand", async () => {
    const { session, pages, now } = await made("- one point\n- two points\n- three points");
    const bold = structuredClone((now() as TextElement).text);
    for (const run of bold.paragraphs[1]!.runs) run.b = true;
    session.elements.patch({ x: 100, y: 200, w: 500, h: 220, text: bold as never }, [now().id]);
    expect(await standingOf(session.host, now())).toBe("current");

    pages.edit(PATH, "- one point\n- two better points\n- three points\n- four points");
    expect(await standingOf(session.host, now())).toBe("changed");
    const before = JSON.stringify(session.slide);
    expect(await updateFromPages(session, [now().id])).toMatchObject({ updated: 1, missing: 0 });
    expect(lines(now())).toEqual(["one point", "two better points", "three points", "four points"]);
    expect(now()).toMatchObject({ x: 100, y: 200, w: 500, h: 220 });
    expect((now() as TextElement).text.paragraphs[1]!.runs[0]!.b).toBe(true);
    expect(await standingOf(session.host, now())).toBe("current");
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
  });

  it("tells of words changed by hand first, and keeps them where the page did not change", async () => {
    const { session, pages, now } = await made("- one point\n- two points");
    const mine = structuredClone((now() as TextElement).text);
    mine.paragraphs[0]!.runs = [{ t: "my own words" }];
    session.elements.patch({ text: mine as never }, [now().id]);
    pages.edit(PATH, "- one point\n- two better points");
    expect(await updateFromPages(session, [now().id])).toMatchObject({ updated: 0, edited: 1 });
    expect(lines(now())).toEqual(["my own words", "two points"]);

    const rows = await reviewSources(session);
    expect(rows).toMatchObject([{ state: "edited", element: now().id }]);
    const found = await blockNow(session, now());
    session.core.applyBatch(await updateOperations(session, session.state.slideId, now().id, found!));
    expect(lines(now())).toEqual(["my own words", "two better points"]);
  });

  it("keeps the slide as it is when that is chosen, and does not ask again", async () => {
    const { session, pages, now } = await made("- one point\n- two points");
    const mine = structuredClone((now() as TextElement).text);
    mine.paragraphs[0]!.runs = [{ t: "my own words" }];
    session.elements.patch({ text: mine as never }, [now().id]);
    pages.edit(PATH, "- one point\n- two better points");
    await applyReview(session, await reviewSources(session), new Set(), new Map());
    expect(lines(now())).toEqual(["my own words", "two points"]);
    expect(await reviewSources(session)).toEqual([]);
  });

  it.each([
    ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |", "| a | b |\n|---|---|\n| 1 | 5 |\n| 3 | 4 |\n| 6 | 7 |", "table"],
    ["```python\nprint(1)\nprint(2)\n```", "```python\nprint(1)\nprint(3)\n```", "code"],
    ["$$\nx^2 + y\n$$", "$$\nx^2 + z\n$$", "math"],
    ["```mermaid\nflowchart LR\n  A[One] --> B[Two]\n```", "```mermaid\nflowchart LR\n  A[One] --> B[Three]\n```", "group"],
  ])("updates %j too", async (was, is, type) => {
    const { session, pages, now } = await made(was);
    expect(now().type).toBe(type);
    pages.edit(PATH, is);
    const before = JSON.stringify(session.slide);
    expect(await updateFromPages(session)).toMatchObject({ updated: 1 });
    expect(now().source?.markdown).toBe(is);
    expect(await standingOf(session.host, now())).toBe("current");
    if (type === "table") expect((now() as Extract<Element, { type: "table" }>).rows.map((row) => row.cells.map((cell) => cell.text.paragraphs[0]!.runs.map((run) => run.t).join("")))).toEqual([["a", "b"], ["1", "5"], ["3", "4"], ["6", "7"]]);
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
  });

  it("changes nothing when the page has nothing like it any more", async () => {
    const { session, pages, now } = await made("The first point is about cost.");
    pages.edit(PATH, "Quite another page.");
    const before = JSON.stringify(session.slide);
    expect(await updateFromPages(session)).toMatchObject({ updated: 0, missing: 1 });
    expect(await standingOf(session.host, now())).toBe("missing");
    expect(JSON.stringify(session.slide)).toBe(before);
  });
});
