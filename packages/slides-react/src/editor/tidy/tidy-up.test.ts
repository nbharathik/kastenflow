import type { Element } from "@kasten-slides/wasm";
import { readingOrder } from "@kasten-slides/wasm";
import { beforeAll, describe, expect, it } from "vitest";

import { loadEngine, newDeck } from "../../test/engine.ts";
import type { Box } from "../../theme/index.ts";

import { shape, textBox } from "../factory.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { tidyCommands } from "./commands.ts";
import { type Piece, tidyUp } from "./tidy-up.ts";

const page = { w: 960, h: 540 };
const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const free = (boxes: Box[]): Piece[] => boxes.map((b, i) => ({ id: String(i), box: b, size: "free" }));
const tidy = (boxes: Box[]) => tidyUp(free(boxes), page)!;

beforeAll(loadEngine);

describe("tidying up", () => {
  it("puts a loose row on one line, in one size, with the middle gap", () => {
    const { kind, boxes } = tidy([box(60, 100, 200, 100), box(281, 108, 195, 104), box(500, 95, 204, 98)]);
    expect(kind).toBe("row");
    expect(new Set(boxes.map((b) => `${b.y} ${b.w} ${b.h}`)).size).toBe(1);
    expect(boxes[1]!.x - boxes[0]!.x).toBe(boxes[2]!.x - boxes[1]!.x);
    expect(boxes[0]!.x).toBe(60);
    expect(boxes[2]!.x + boxes[2]!.w).toBeLessThanOrEqual(704);
  });

  it("knows a column, even when its boxes overlap a little", () => {
    const { kind, boxes } = tidy([box(100, 60, 300, 80), box(106, 130, 300, 80), box(97, 230, 300, 80)]);
    expect(kind).toBe("column");
    expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
    expect(boxes[1]!.y).toBeGreaterThanOrEqual(boxes[0]!.y + 80);
    expect(boxes[2]!.y - boxes[1]!.y).toBeCloseTo(boxes[1]!.y - boxes[0]!.y);
  });

  it("knows a grid, with a place left empty", () => {
    const { kind, boxes } = tidy([box(50, 50, 200, 100), box(280, 58, 210, 100), box(505, 47, 200, 104), box(55, 190, 200, 100), box(275, 180, 200, 100)]);
    expect(kind).toBe("grid");
    expect(boxes[3]!.x).toBe(boxes[0]!.x);
    expect(boxes[4]!.x).toBe(boxes[1]!.x);
    expect(boxes[2]!.y).toBe(boxes[0]!.y);
    expect(boxes[4]!.y).toBe(boxes[3]!.y);
  });

  it("keeps a wide box over a row of small ones", () => {
    const { kind, boxes } = tidy([box(60, 40, 700, 60), box(64, 130, 210, 100), box(310, 136, 210, 100), box(550, 130, 210, 100)]);
    expect(kind).toBe("rows");
    expect(boxes[0]!.w).toBe(700);
    expect(boxes[1]!.x).toBe(boxes[0]!.x);
    expect(new Set(boxes.slice(1).map((b) => b.y)).size).toBe(1);
  });

  it("leaves plainly different sizes, keeps a picture's proportions and never squeezes words", () => {
    const pieces: Piece[] = [
      { id: "a", box: box(50, 100, 100, 100), size: "free" },
      { id: "b", box: box(170, 100, 160, 110), size: "ratio" },
      { id: "c", box: box(350, 100, 300, 104), size: "free", fits: (_, h) => h >= 104 },
    ];
    const { boxes } = tidyUp(pieces, page)!;
    expect(boxes.map((b) => b.h)).toEqual([104, 104, 104]);
    expect(boxes[1]!.w / boxes[1]!.h).toBeCloseTo(160 / 110, 2);
    expect(boxes[2]!.w).toBe(300);
    expect(boxes[0]!.w).toBe(100);
  });

  it("keeps the order, stays on the page and has nothing to do a second time", () => {
    let seed = 7;
    const random = (most: number) => (seed = (seed * 16807) % 2147483647) % most;
    for (let round = 0; round < 300; round++) {
      const across = 1 + random(4);
      const down = 1 + random(3);
      if (across * down < 2) continue;
      const boxes = Array.from({ length: across * down }, (_, i) => box(20 + (i % across) * 220 + random(24), 20 + Math.floor(i / across) * 160 + random(24), 170 + random(20), 110 + random(14)));
      const first = tidy(boxes);
      expect(first.boxes.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= 960.1 && b.y + b.h <= 540.1)).toBe(true);
      expect(readingOrder(first.boxes)).toEqual(boxes.map((_, i) => i));
      expect(tidy(first.boxes).moved).toBe(false);
    }
  });
});

describe("the command", () => {
  async function open(elements: Element[]) {
    const engine = await newDeck("Tidy");
    const host = new MemoryHost();
    const session = new EditorSession(engine, host, { saveDelay: 60_000 });
    session.slides.add({ layout: "blank" });
    const ids = session.elements.insert(elements);
    session.select(ids);
    const ctx = { session, ui: new EditorUi() };
    return { session, host, ids, run: () => tidyCommands[0]!.run(ctx), enabled: () => tidyCommands[0]!.enabled!(session.state, ctx.ui.state, host) };
  }
  const at = (session: EditorSession, id: string) => session.slide.elements.find((e) => e.id === id)!;

  it("is one step of undo, moves nothing that is not picked, and says when all is tidy", async () => {
    const { session, host, ids, run } = await open([shape("rect", box(60, 100, 200, 100)), shape("rect", box(300, 110, 196, 100)), shape("rect", box(520, 96, 200, 100)), shape("rect", box(400, 400, 90, 90))]);
    session.select(ids.slice(0, 3));
    const before = JSON.stringify(session.slide);
    const other = JSON.stringify(at(session, ids[3]!));
    run();
    expect(new Set(ids.slice(0, 3).map((id) => at(session, id).y)).size).toBe(1);
    expect(JSON.stringify(at(session, ids[3]!))).toBe(other);
    expect(session.state.settle).toBe("glide");
    const { revision } = session.state;
    run();
    expect(session.state.revision).toBe(revision);
    expect(host.notices).toEqual(["Already tidy."]);
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
  });

  it("keeps angles and words, moves a group as one, and leaves out what is locked", async () => {
    const { session, ids, run, enabled } = await open([
      { ...shape("rect", box(60, 100, 100, 100)), rotation: 20 } as Element,
      textBox(box(240, 112, 150, 100), "Some words that are read"),
      { ...shape("rect", box(480, 300, 100, 100)), locked: true } as Element,
      shape("ellipse", box(600, 104, 40, 40)),
      shape("ellipse", box(650, 124, 40, 60)),
    ]);
    const group = session.core.apply("group_elements", { slide: session.slide.id, ids: ids.slice(3) }).output.group;
    session.select([ids[0]!, ids[1]!, ids[2]!, group]);
    const locked = JSON.stringify(at(session, ids[2]!));
    run();
    const [turned, words, held] = [at(session, ids[0]!), at(session, ids[1]!), at(session, group)];
    expect([turned.rotation, turned.w, turned.h]).toEqual([20, 100, 100]);
    expect(words.type === "text" && words.text.paragraphs[0]!.runs[0]!.t).toBe("Some words that are read");
    expect(held.type === "group" && held.children[1]!.x! - held.children[0]!.x!).toBeCloseTo(50);
    expect(JSON.stringify(at(session, ids[2]!))).toBe(locked);
    session.select([ids[0]!, ids[2]!]);
    expect(enabled()).toBe(false);
  });
});
