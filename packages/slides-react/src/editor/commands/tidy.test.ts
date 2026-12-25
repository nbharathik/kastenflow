import { describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { image, shape, textBox } from "../factory.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { cutFor, swapped, tidyUp } from "./tidy.ts";

const slide = { w: 960, h: 540 };
const box = (id: string, x: number, y: number, w = 100, h = 60) => ({ id, x, y, w, h });
const at = (places: ReadonlyMap<string, { x: number; y: number }>) => Object.fromEntries([...places].map(([id, p]) => [id, [p.x, p.y]]));

describe("tidying up", () => {
  it("gives a row one line and equal gaps between its ends", () => {
    expect(at(tidyUp([box("c", 400, 100), box("a", 100, 100), box("b", 210, 108)], slide))).toEqual({ a: [100, 100], b: [250, 100], c: [400, 100] });
  });

  it("gives a column the same, down", () => {
    expect(at(tidyUp([box("a", 100, 40), box("b", 104, 130), box("c", 100, 300)], slide))).toEqual({ a: [100, 40], b: [100, 170], c: [100, 300] });
  });

  it("makes a grid of rows, the last one short", () => {
    const places = at(tidyUp([box("a", 100, 100), box("b", 220, 96), box("c", 340, 103), box("d", 98, 200), box("e", 226, 205)], slide));
    expect(places.a).toEqual([98, 96]);
    expect(places.d?.[0]).toBe(places.a?.[0]);
    expect(places.e?.[0]).toBe(places.b?.[0]);
    expect(places.c?.[1]).toBe(places.a?.[1]);
  });

  it("puts a gap between things that lay over each other, and keeps the row on the slide", () => {
    const places = at(tidyUp([box("a", 700, 100), box("b", 740, 100), box("c", 780, 100)], slide));
    expect(places).toEqual({ a: [628, 100], b: [744, 100], c: [860, 100] });
  });

  it("leaves what is tidy as it is", () => {
    const row = [box("a", 0, 0), box("b", 120, 0), box("c", 240, 0)];
    expect(at(tidyUp(row, slide))).toEqual({ a: [0, 0], b: [120, 0], c: [240, 0] });
  });
});

describe("changing places", () => {
  it("fills the same length with the same gap, whatever the sizes", () => {
    expect(at(swapped(box("a", 100, 50, 100), box("b", 220, 50, 300)))).toEqual({ a: [420, 50], b: [100, 50] });
  });
});

describe("a picture made another shape", () => {
  it("is cut, not squashed", () => {
    expect(cutFor({ left: 0, top: 0, right: 0, bottom: 0 }, { w: 200, h: 100 }, { w: 100, h: 100 })).toEqual({ left: 0.25, top: 0, right: 0.25, bottom: 0 });
  });
});

describe("on a slide", () => {
  const open = async () => new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
  const boxes = (session: EditorSession, ids: readonly string[]) => ids.map((id) => session.elements.boxOf(session.elements.find([id])[0]!)!);

  it("copies again by the step the copy was moved, each copy one undo", async () => {
    const session = await open();
    const [first] = session.elements.insert([shape("rect", { x: 100, y: 100, w: 80, h: 40 })]);
    session.elements.duplicate();
    expect(boxes(session, session.state.selection)).toMatchObject([{ x: 116, y: 116 }]);
    session.elements.place(new Map([[session.state.selection[0]!, { x: 200, y: 100, w: 80, h: 40 }]]));
    session.elements.duplicate();
    session.elements.duplicate();
    expect(boxes(session, session.state.selection)).toMatchObject([{ x: 400, y: 100 }]);
    session.undo();
    expect(session.slide.elements.filter((e) => e.type === "shape")).toHaveLength(3);
    // Something else picked starts afresh.
    session.elements.duplicate([first!]);
    expect(boxes(session, session.state.selection)).toMatchObject([{ x: 116, y: 116 }]);
  });

  it("repeats a drag that copied, and several things by one step", async () => {
    const session = await open();
    const ids = session.elements.insert([shape("rect", { x: 0, y: 0, w: 40, h: 40 }), shape("ellipse", { x: 60, y: 0, w: 40, h: 40 })]);
    session.elements.duplicate(ids, 0, 100);
    session.elements.duplicate();
    expect(boxes(session, session.state.selection).map((b) => [b.x, b.y])).toEqual([[0, 200], [60, 200]]);
  });

  it("makes all as big as the first one picked, cutting the picture, in one undo", async () => {
    const session = await open();
    const [a, b, c] = session.elements.insert([shape("rect", { x: 0, y: 0, w: 100, h: 100 }), image("assets/a.png", { x: 200, y: 0, w: 200, h: 100 }), textBox({ x: 500, y: 0, w: 60, h: 30 }, "Hi")]);
    const before = JSON.stringify(session.slide);
    session.select([a!, b!, c!]);
    session.elements.sameSize("size");
    expect(boxes(session, [b!, c!])).toMatchObject([{ x: 200, w: 100, h: 100 }, { x: 500, w: 100, h: 100 }]);
    expect(session.elements.find([b!])[0]).toMatchObject({ crop: { left: 0.25, right: 0.25 } });
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
    session.elements.sameSize("width");
    expect(boxes(session, [b!, c!])).toMatchObject([{ w: 100, h: 50 }, { w: 100, h: 30 }]);
  });

  it("tidies and swaps in one undo each, and leaves a locked thing", async () => {
    const session = await open();
    const ids = session.elements.insert([shape("rect", { x: 100, y: 100, w: 100, h: 60 }), shape("rect", { x: 210, y: 106, w: 100, h: 60 }), shape("rect", { x: 400, y: 100, w: 100, h: 60 })]);
    session.elements.tidy();
    expect(boxes(session, ids).map((b) => [b.x, b.y])).toEqual([[100, 100], [250, 100], [400, 100]]);
    session.undo();
    expect(boxes(session, ids)[1]).toMatchObject({ x: 210, y: 106 });
    session.elements.swap([ids[0]!, ids[2]!]);
    expect(boxes(session, ids).map((b) => b.x)).toEqual([400, 210, 100]);
    session.elements.lock(true, [ids[0]!]);
    session.elements.swap([ids[0]!, ids[2]!]);
    expect(boxes(session, ids).map((b) => b.x)).toEqual([400, 210, 100]);
  });
});
