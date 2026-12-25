// Where a new thing goes: the slot that is picked, then the first empty slot that suits it, then the free place in line with the title,
// and never on somebody's words. Every way of adding something asks the same function.

import type { Element, Text } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { newDeck } from "../test/engine.ts";
import { pasteWords } from "./clipboard/paste-words.ts";
import { runCommand } from "./commands/index.ts";
import { plainText } from "./factory.ts";
import { insertPictures } from "./gallery/pictures.ts";
import { insertBlock } from "./ideas/apply.ts";
import { designIdeas } from "./ideas/ideas.ts";
import { insertComposite, shownSlide } from "./insert-composite.ts";
import { MemoryHost } from "./memory-host.ts";
import { occupiedBy, placeNew } from "./placement.ts";
import { EditorSession } from "./session/session.ts";
import type { Box } from "./session/types.ts";
import { EditorUi } from "./ui-state.ts";
import { wordsBox } from "./words-box.ts";

const crosses = (a: Box, b: Box): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

async function open(layout: string) {
  const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
  session.slides.add({ layout });
  const slot = (role: string) => session.slide.elements.find((e) => e.placeholder === role)!;
  const last = () => session.slide.elements.find((e) => e.id === session.state.selection[0])!;
  const box = (element: Element) => session.elements.boxOf(element)!;
  const write = (role: string, ...lines: string[]) =>
    session.elements.setText(slot(role).id, role === "title" ? plainText(lines.join(" ")) : { paragraphs: lines.map((t) => ({ runs: [{ t }], list: "bullet" as const })) });
  return { session, ui: new EditorUi(), slot, last, box, write };
}
const photo = (n: number, size = { w: 1200, h: 800 }) => ({ path: `assets/p${n}.png`, size, alt: `p${n}` });

describe("an empty slot", () => {
  it("takes a chart, all of it and in line with the title, in one step of undo", async () => {
    const { session, slot, last, box } = await open("title-body");
    const body = box(slot("body"));
    insertComposite(session, "chart");
    expect(last()).toMatchObject({ type: "chart", placeholder: "body" });
    expect(box(last())).toEqual(body);
    expect(session.slide.elements).toHaveLength(2);
    session.undo();
    expect(slot("body").type).toBe("text");
    expect(session.slide.elements).toHaveLength(2);
  });

  it("is the one picked, before the first that suits", async () => {
    const { session, slot, last } = await open("two-columns");
    session.select([slot("body2").id]);
    insertComposite(session, "chart");
    expect(last().placeholder).toBe("body2");
    insertComposite(session, "code");
    expect(last()).toMatchObject({ type: "code", placeholder: "body" });
  });

  it("for a picture is taken before one for text, and the picture is cropped to fill it", async () => {
    const { session, slot, last } = await open("title-image");
    insertPictures(session, [photo(1)]);
    expect(last()).toMatchObject({ type: "image", src: "assets/p1.png", placeholder: "image" });
    expect((last() as { crop?: unknown }).crop).toBeTruthy();
    expect(slot("body").type).toBe("text");
  });

  it("of the Code layout takes a code block", async () => {
    const { session, last } = await open("code");
    insertComposite(session, "code");
    expect(last()).toMatchObject({ type: "code", placeholder: "code" });
    expect(session.slide.elements).toHaveLength(2);
  });

  it.each(["chart", "table"])("that a layout keeps for a %s takes one, in the stead of the sample", async (role) => {
    const { session, slot, last, box } = await open(role);
    const place = box(slot(role));
    const before = JSON.stringify(session.slide);
    insertComposite(session, "chart");
    expect(last()).toMatchObject({ type: "chart", placeholder: role, title: "Sales by quarter" });
    expect(box(last())).toEqual(place);
    expect(session.slide.elements).toHaveLength(3);
    // What was put there is somebody's now: the next one goes elsewhere.
    insertComposite(session, "chart");
    expect(session.slide.elements).toHaveLength(4);
    session.undo();
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
  });

  it("for a picture at the edge of the slide takes a chart inside the margins", async () => {
    const { session, slot, last, box, write } = await open("title-image");
    const place = box(slot("image"));
    write("body", "One");
    insertComposite(session, "chart");
    expect(last().placeholder).toBe("image");
    expect(box(last()).x + box(last()).w).toBeLessThan(960 - 20);
    expect(box(last()).x).toBe(place.x);
  });

  it("for a line of words does not make a chart tiny beside its prompt", async () => {
    const { session, last, box, write } = await open("title");
    write("title", "Talk");
    insertComposite(session, "chart");
    expect(box(last()).w).toBeGreaterThan(200);
  });

  it("takes a part and leaves the title alone", async () => {
    const { session, slot } = await open("title-body");
    session.select([slot("title").id]);
    insertBlock(session, "timeline");
    expect(slot("title").type).toBe("text");
    expect(session.slide.elements.map((e) => e.type).sort()).toEqual(["group", "text"]);
  });

  it("that is picked takes a part, and the slot beside it stays", async () => {
    const { session, slot, box } = await open("two-columns");
    const right = box(slot("body2"));
    session.select([slot("body2").id]);
    insertBlock(session, "steps");
    const part = session.slide.elements.find((e) => e.type === "group")!;
    expect(crosses(box(part), box(slot("body")))).toBe(false);
    expect(box(part).x).toBeGreaterThanOrEqual(right.x - 1);
    expect(session.slide.elements.some((e) => e.placeholder === "body2")).toBe(false);
    session.undo();
    expect(slot("body2").type).toBe("text");
  });

  it("is not taken by a small thing, unless it is picked", async () => {
    const { session, slot, last } = await open("title-body");
    insertComposite(session, "math");
    expect(last().placeholder ?? null).toBeNull();
    expect(slot("body")).toBeDefined();
    session.undo();
    session.select([slot("body").id]);
    insertComposite(session, "math");
    expect(last().placeholder).toBe("body");
  });
});

describe("another layout", () => {
  it("moves what fills a slot with the slot, off the slots that are empty there", async () => {
    const { session, slot, last, box } = await open("title-body");
    insertComposite(session, "chart");
    const chart = last();
    session.slides.setLayout("title-image");
    const now = session.slide.elements.find((e) => e.id === chart.id)!;
    expect(crosses(box(now), box(slot("image")))).toBe(false);
    // The idea with a layout shows it there before it is picked, and what the layout has no slot for is not offered it.
    session.undo();
    const deck = { ...session.deck, theme: { ...session.deck.theme, layouts: session.deck.theme.layouts.filter((l) => /^(title-image|title-body|title-only)$/.test(l.name)) } };
    const slide = { ...session.slide, elements: session.slide.elements.map((e) => (e.placeholder === "title" && e.type === "text" ? { ...e, text: plainText("Sales") } : e)) };
    const ideas = designIdeas({ deck, ideas: () => [] }, slide);
    const idea = ideas.find((i) => i.id === "layout:title-image")!;
    expect(idea.preview.elements.find((e) => e.id === chart.id)).toMatchObject({ x: box(now).x, w: box(now).w });
    expect(ideas.map((i) => i.id)).not.toContain("layout:title-only");
  });
});

describe("the free place", () => {
  it("is in line with the title and off the words of the slide", async () => {
    const { session, slot, last, box, write } = await open("title-body");
    write("title", "Why search fails");
    write("body", "Too many results", "No order", "No context");
    insertComposite(session, "chart");
    const placed = box(last());
    const words = { ...box(slot("body")), w: 330, h: 120 };
    expect(crosses(placed, words), JSON.stringify(placed)).toBe(false);
    expect(crosses(placed, box(slot("title")))).toBe(false);
    expect(placed.w).toBeGreaterThan(300);
  });

  it("lets a table be narrower, never lower than its words", async () => {
    const { session, slot, box, write } = await open("title-body");
    write("title", "Seven points");
    write("body", "One", "Two", "Three", "Four", "Five", "Six", "Seven");
    const on = shownSlide(session);
    const { box: placed } = placeNew(on, { w: 480, h: 132 }, { slots: "block", fit: "wide", least: { w: 180, h: 120 } });
    expect(placed.h).toBe(132);
    expect(crosses(placed, wordsBox(session.deck.theme, box(slot("body")), (slot("body") as { text: Text }).text, { style: "body" })), JSON.stringify(placed)).toBe(false);
  });

  it("starts at the title's left edge under a title alone", async () => {
    const { session, slot, last, box, write } = await open("title-only");
    write("title", "Results");
    insertComposite(session, "chart");
    expect(box(last()).x).toBe(box(slot("title")).x);
  });

  it("holds several pictures side by side, over nothing and not over each other, in one step of undo", async () => {
    const { session, slot, box, write } = await open("title-only");
    write("title", "Three photos");
    const ids = insertPictures(session, [photo(1), photo(2, { w: 600, h: 900 }), photo(3)]);
    const boxes = ids.map((id) => box(session.slide.elements.find((e) => e.id === id)!));
    expect(boxes).toHaveLength(3);
    const all = [box(slot("title")), ...boxes];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(crosses(a, b), JSON.stringify([a, b])).toBe(false)));
    expect(boxes.every((b) => b.x >= 0 && b.x + b.w <= 960 && b.y + b.h <= 540)).toBe(true);
    session.undo();
    expect(session.slide.elements).toHaveLength(1);
  });

  it("is where a second and a third thing go too, each beside the last", async () => {
    const { session, write } = await open("title-only");
    write("title", "Growing");
    for (const kind of ["chart", "math", "qr"] as const) insertComposite(session, kind);
    const boxes = occupiedBy(session.deck.theme, session.slide.layout, session.slide.elements, session.deck.size);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(crosses(a, b), JSON.stringify(boxes)).toBe(false)));
  });
});

describe("pictures at the pointer", () => {
  it("stay there, side by side", async () => {
    const { session, box } = await open("blank");
    const ids = insertPictures(session, [photo(1), photo(2)], { x: 480, y: 270 });
    const [a, b] = ids.map((id) => box(session.slide.elements.find((e) => e.id === id)!));
    expect(crosses(a!, b!)).toBe(false);
    expect((a!.x + b!.x + b!.w) / 2).toBeCloseTo(480, -1);
  });

  it("go in the empty slot under it", async () => {
    const { session, slot, box } = await open("title-image");
    const at = box(slot("image"));
    insertPictures(session, [photo(1)], { x: at.x + 20, y: at.y + 20 });
    expect(slot("image")).toMatchObject({ src: "assets/p1.png" });
  });
});

describe("pasted words", () => {
  it("are the title of a new slide, and its list when they are lines", async () => {
    const { session, slot } = await open("title-body");
    session.select([slot("title").id]);
    pasteWords(session, "Why search fails");
    expect(slot("title")).toMatchObject({ text: { paragraphs: [{ runs: [{ t: "Why search fails" }] }] } });
    pasteWords(session, "- One\n  - Inside\n- Two");
    const body = slot("body");
    expect(body.type === "text" && body.text.paragraphs.map((p) => [p.runs[0]?.t, p.list, p.level ?? 0])).toEqual([
      ["One", "bullet", 0],
      ["Inside", "bullet", 1],
      ["Two", "bullet", 0],
    ]);
  });

  it("have their numbers back as the list's own, and keep one the list would give another", async () => {
    const pasted = async (words: string) => {
      const { session, slot } = await open("title-body");
      session.select([slot("body").id]);
      pasteWords(session, words);
      const body = slot("body");
      return body.type === "text" ? body.text.paragraphs.map((p) => [p.runs[0]?.t, p.list ?? null, p.level ?? 0]) : [];
    };
    expect(await pasted("1. First\n2. Second\n   a. sub\n3. Third")).toEqual([
      ["First", "number", 0],
      ["Second", "number", 0],
      ["sub", "number", 1],
      ["Third", "number", 0],
    ]);
    expect(await pasted("3) Third\n4) Fourth")).toEqual([["3) Third", null, 0], ["4) Fourth", null, 0]]);
    expect(await pasted("- One\n    - Inside\netc. and more")).toEqual([["One", "bullet", 0], ["Inside", "bullet", 1], ["etc. and more", "bullet", 0]]);
  });

  it("are a code block in the slot for code", async () => {
    const { session, slot } = await open("code");
    session.select([slot("code").id]);
    pasteWords(session, "for x in y:\n    go(x)");
    expect(slot("code")).toMatchObject({ type: "code", code: "for x in y:\n    go(x)" });
  });
});

describe("the text box of the Insert menu", () => {
  it("goes under the prompts of the slots that are still empty", async () => {
    const { session, ui, slot, last, box } = await open("title-body");
    await runCommand("insert.text-box", { session, ui });
    expect(box(last()).x).toBe(box(slot("title")).x);
    expect(box(last()).y).toBeGreaterThan(box(slot("body")).y + 30);
  });
});
