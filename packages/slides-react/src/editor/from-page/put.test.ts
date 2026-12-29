import type { Element } from "@kasten-slides/wasm";
import { pageMadeOf } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { type FakePages, withPages } from "../../pages/fake-pages.ts";
import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { putBlocks } from "./put.ts";
import { addRest, heldOffer, offerShown, watchOffer } from "./rest.ts";

const PATH = "projects/talk/plan.md";

async function start(markdown: string, layout = "title-body"): Promise<{ session: EditorSession; pages: FakePages; host: MemoryHost; told: string[] }> {
  const host = new MemoryHost();
  const told: string[] = [];
  Object.assign(host, { notify: (message: string) => void told.push(message) });
  const pages = withPages(host, [{ path: PATH, title: "Plan", markdown }]);
  const session = new EditorSession(await newDeck(), host, { saveDelay: 60_000, onError: (message) => told.push(message) });
  session.slides.add({ layout });
  return { session, pages, host, told };
}

const byId = (session: EditorSession, id: string | undefined): Element => session.slide.elements.find((element) => element.id === id) as Element;

describe("blocks of a page on a slide", () => {
  it.each([
    ["Some **words** of it.", "text"],
    ["## A heading", "text"],
    ["- one\n- two", "text"],
    ["> Said once.", "text"],
    ["| a | b |\n|---|---|\n| 1 | 2 |", "table"],
    ["![Lake](assets/lake.png)", "image"],
    ["![Wave](assets/wave.animation.svg)", "image"],
    ["$$\nx^2\n$$", "math"],
    ["```python\nprint(1)\n```", "code"],
    ["```mermaid\nflowchart LR\n  A[One] --> B[Two]\n```", "group"],
  ])("makes of %j the element it is, in one step of undo, and remembers the page", async (markdown, type) => {
    const { session, told } = await start(`Before.\n\n${markdown}\n\nAfter.`);
    const before = JSON.stringify(session.slide);
    const ids = await putBlocks(session, { page: PATH, markdown });
    expect(told).toEqual([]);
    expect(ids).toHaveLength(1);
    const made = byId(session, ids[0]);
    expect(made.type).toBe(type);
    expect(made.source).toMatchObject({ page: PATH, title: "Plan", kind: "block", sync: true, markdown, at: 1 });
    // What the engine keeps is what the fingerprint was taken of, so an untouched element is never taken for a changed one.
    expect(made.source?.made).toBe(pageMadeOf(made));
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
  });

  it("fills the empty body with words, and goes beside what is there when it is filled", async () => {
    const { session } = await start("- one\n- two\n\nMore.");
    const body = session.slide.elements.find((element) => element.placeholder === "body") as Element;
    expect(await putBlocks(session, { page: PATH, markdown: "- one\n- two" })).toEqual([body.id]);
    const [more] = await putBlocks(session, { page: PATH, markdown: "More." });
    expect(more).not.toBe(body.id);
  });

  it("puts a heading in the empty title it is let go over", async () => {
    const { session } = await start("## The point");
    const title = session.slide.elements.find((element) => element.placeholder === "title") as Element;
    const box = session.elements.boxOf(title) as { x: number; y: number; w: number; h: number };
    expect(await putBlocks(session, { page: PATH, markdown: "## The point" }, { x: box.x + box.w / 2, y: box.y + box.h / 2 })).toEqual([title.id]);
    expect(byId(session, title.id)).toMatchObject({ text: { paragraphs: [{ runs: [{ t: "The point" }] }] } });
  });

  it("draws a diagram the page shows, and never puts the marks of the page on the slide", async () => {
    const { session, host } = await start("![[Flow.drawio]]\n\n![[board.canvas]]");
    Object.assign(host, { drawDiagram: async (source: string) => ({ path: "assets/flow.svg", source, name: "Flow", width: 400, height: 200 }) });
    const [id] = await putBlocks(session, { page: PATH, markdown: "![[diagrams/Flow.drawio]]" });
    expect(byId(session, id)).toMatchObject({ type: "image", src: "assets/flow.svg", "x-diagram": "diagrams/Flow.drawio", source: { markdown: "![[diagrams/Flow.drawio]]", at: 0 } });
    session.slides.add({ layout: "title-body" });
    const [other] = await putBlocks(session, { page: PATH, markdown: "![[board.canvas]]" });
    expect(byId(session, other)).toMatchObject({ type: "text", text: { paragraphs: [{ runs: [{ t: "board" }] }] } });
  });
});

const points = Array.from({ length: 60 }, (_, i) => `- point number ${i + 1}`);

const wordsOf = (session: EditorSession): string[] =>
  session.deck.slides.flatMap((slide) => slide.elements.flatMap((element) => (element.type === "text" && element.source ? element.text.paragraphs.map((p) => p.runs.map((run) => run.t).join("")) : [])));

describe("what does not fit", () => {
  it("is offered, and goes on next slides with the same title: nothing is lost, and one undo takes it back", async () => {
    const { session } = await start(points.join("\n"));
    const title = session.slide.elements.find((element) => element.placeholder === "title") as Element;
    session.run(() => session.core.apply("patch_elements", { slide: session.state.slideId, patches: [{ id: title.id, patch: { text: { paragraphs: [{ runs: [{ t: "Points" }] }] } } as never }] }));
    const stop = watchOffer(session, () => undefined);
    await putBlocks(session, { page: PATH, markdown: points.join("\n") });
    expect(offerShown(session)).not.toBeNull();
    const [count, here] = [session.deck.slides.length, session.state.slideId];
    expect(addRest(session)).toBe(true);
    expect(wordsOf(session)).toEqual(points.map((point) => point.slice(2)));
    const added = session.deck.slides.slice(count);
    expect(added.length).toBeGreaterThan(0);
    for (const slide of added) expect(slide.elements.find((element) => element.placeholder === "title")).toMatchObject({ text: { paragraphs: [{ runs: [{ t: "Points" }] }] } });
    session.undo();
    expect(session.deck.slides).toHaveLength(count);
    session.goTo(here);
    expect(offerShown(session)).not.toBeNull();
    stop();
  });

  it("goes on a next slide at once where nothing can show the offer", async () => {
    const { session, told } = await start(points.join("\n"));
    await putBlocks(session, { page: PATH, markdown: points.join("\n") });
    expect(wordsOf(session)).toEqual(points.map((point) => point.slice(2)));
    expect(told).toEqual(["The rest is on the next slide."]);
  });

  it("is all of it where the slide has no room", async () => {
    const { session } = await start("Words.", "blank");
    session.elements.insert(Array.from({ length: 5 }, (_, i) => ({ type: "shape", id: "", shape: "rect", x: 0, y: i * 108, w: 960, h: 108 }) as unknown as Element));
    const stop = watchOffer(session, () => undefined);
    expect(await putBlocks(session, { page: PATH, markdown: "Words." })).toEqual([]);
    expect(heldOffer(session)?.rest).toBe("Words.");
    addRest(session);
    expect(wordsOf(session)).toEqual(["Words."]);
    stop();
  });
});
