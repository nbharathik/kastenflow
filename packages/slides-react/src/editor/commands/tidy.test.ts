import { describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { image, shape, textBox } from "../factory.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { cutFor, swapped } from "./tidy.ts";

const box = (id: string, x: number, y: number, w = 100, h = 60) => ({ id, x, y, w, h });
const at = (places: ReadonlyMap<string, { x: number; y: number }>) => Object.fromEntries([...places].map(([id, p]) => [id, [p.x, p.y]]));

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

  it("swaps in one undo, and leaves a locked thing", async () => {
    const session = await open();
    const ids = session.elements.insert([shape("rect", { x: 100, y: 100, w: 100, h: 60 }), shape("rect", { x: 210, y: 106, w: 100, h: 60 }), shape("rect", { x: 400, y: 100, w: 100, h: 60 })]);
    session.elements.swap([ids[0]!, ids[2]!]);
    expect(boxes(session, ids).map((b) => b.x)).toEqual([400, 210, 100]);
    session.elements.lock(true, [ids[0]!]);
    session.elements.swap([ids[0]!, ids[2]!]);
    expect(boxes(session, ids).map((b) => b.x)).toEqual([400, 210, 100]);
  });
});
