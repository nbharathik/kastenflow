// What the keys do in a list, a grouped list, a gallery and a board.

import { describe, expect, it } from "vitest";

import { commandOf, EMPTY, findRow, follow, goFrom, goTo, letGo, pickTo, repeats, run, settle, shapeOf, subjects, type Direction, type ListState } from "./list-core";

const press = (key: string, held: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held });
const CAN = { pick: true, peek: true, fold: true };
const on = (current: string, more: Partial<ListState> = {}): ListState => ({ ...EMPTY, current, ...more });
const flat = shapeOf(["a", "b", "c", "d"]);
const grouped = shapeOf([
  { id: "G1", items: ["a", "b"] },
  { id: "G2", items: ["c", "d"], folded: true },
  { id: "G3", items: ["e"] },
]);
const picks = (s: ListState) => [...s.picked].sort().join("");

describe("commandOf", () => {
  it("reads the letters only while they are on, and never with a modifier", () => {
    expect(commandOf(press("j"), true)).toEqual({ type: "go", to: "down" });
    expect(commandOf(press("X"), true)).toEqual({ type: "pick" });
    expect(commandOf(press("j"), false)).toEqual({ type: "find", char: "j" });
    expect(commandOf(press("c", { ctrlKey: true }), true)).toBeNull();
    expect(commandOf(press("d", { altKey: true }), true)).toBeNull();
  });

  it("keeps the arrows, Space, Del and Ctrl+A with the letters off", () => {
    expect(commandOf(press("ArrowUp"), false)).toEqual({ type: "go", to: "up" });
    expect(commandOf(press("ArrowUp", { shiftKey: true }), false)).toEqual({ type: "extend", to: "up" });
    expect(commandOf(press(" "), false)).toEqual({ type: "peek" });
    expect(commandOf(press("Delete"), false)).toEqual({ type: "act", action: "trash" });
    expect(commandOf(press("a", { ctrlKey: true }), false)).toEqual({ type: "pick-all" });
    expect(commandOf(press(" ", { ctrlKey: true }), false)).toEqual({ type: "pick" });
    expect(commandOf(press(" ", { metaKey: true }), false)).toBeNull();
  });

  it("filters with / also where that is typed with Shift", () => {
    expect(commandOf(press("/", { shiftKey: true }), true)).toEqual({ type: "filter" });
    expect(commandOf(press("/", { shiftKey: true }), false)).toBeNull();
  });

  it("goes on while a key is held for moving, and for nothing that acts, opens or folds", () => {
    expect(repeats({ type: "go", to: "down" }, "list")).toBe(true);
    expect(repeats({ type: "extend", to: "up" }, "list")).toBe(true);
    expect(repeats({ type: "go", to: "right" }, "board")).toBe(true);
    expect(repeats({ type: "go", to: "right" }, "list")).toBe(false);
    expect(repeats({ type: "act", action: "trash" }, "list")).toBe(false);
    expect(repeats({ type: "peek" }, "list")).toBe(false);
  });
});

describe("moving", () => {
  const walk = (shape: typeof flat, from: string | null, ...to: Direction[]) => to.reduce<string | null>((at, way) => goFrom(shape, at, way) ?? at, from);

  it("enters at the top, or at the end when going up, and stops at the ends", () => {
    expect(goFrom(flat, null, "down")).toBe("a");
    expect(goFrom(flat, null, "up")).toBe("d");
    expect(goFrom(flat, "d", "down")).toBeNull();
    expect(walk(flat, "a", "page-down")).toBe("d");
  });

  it("passes over the header of an open group and stops at a folded one", () => {
    expect(goFrom(grouped, null, "down")).toBe("a");
    expect(goFrom(grouped, "b", "down")).toBe("G2");
    expect(goFrom(grouped, "G2", "down")).toBe("e");
  });

  it("goes to the header with the left arrow, then folds, and the right arrow opens and steps in", () => {
    const head = run(on("b"), grouped, { type: "go", to: "left" }, CAN)!;
    expect(head.state.current).toBe("G1");
    expect(run(head.state, grouped, { type: "go", to: "left" }, CAN)!.fold).toEqual({ id: "G1", folded: true });
    expect(run(on("G2"), grouped, { type: "go", to: "right" }, CAN)!.fold).toEqual({ id: "G2", folded: false });
    expect(run(head.state, grouped, { type: "go", to: "right" }, CAN)!.state.current).toBe("a");
    expect(run(on("a"), flat, { type: "go", to: "left" }, CAN)).toBeNull();
  });

  it("opens beside with the right arrow on a row, in a grouped list too, and closes with the left one before it goes to the header", () => {
    const beside = run(on("a"), flat, { type: "go", to: "right" }, CAN)!.state;
    expect(beside.peek).toBe("a");
    expect(run(beside, flat, { type: "go", to: "right" }, CAN)!.state).toBe(beside);
    expect(run(beside, flat, { type: "go", to: "left" }, CAN)!.state.peek).toBeNull();
    expect(run(on("a"), flat, { type: "go", to: "right" }, { ...CAN, peek: false })).toBeNull();
    const task = run(on("b"), grouped, { type: "go", to: "right" }, CAN)!.state;
    expect(task).toMatchObject({ current: "b", peek: "b" });
    const closed = run(task, grouped, { type: "go", to: "left" }, CAN)!.state;
    expect(closed).toMatchObject({ current: "b", peek: null });
    expect(run(closed, grouped, { type: "go", to: "left" }, CAN)!.state.current).toBe("G1");
  });

  it("keeps the column in a gallery, over a short line and into the next group", () => {
    const gallery = shapeOf([{ id: "G1", items: ["a", "b", "c", "d", "e"] }, { id: "G2", items: ["f", "g", "h"] }], { layout: "gallery", columns: 3 });
    expect(goFrom(gallery, "b", "down")).toBe("e");
    expect(goFrom(gallery, "c", "down")).toBe("e");
    expect(goFrom(gallery, "e", "down")).toBe("g");
    expect(goFrom(gallery, "f", "up")).toBe("d");
    expect(goFrom(gallery, "c", "right")).toBe("d");
  });

  it("moves down and across a board's columns, past an empty one's cards", () => {
    const board = shapeOf([{ id: "G1", items: ["a", "b", "c"] }, { id: "G2", items: ["d"] }, { id: "G3", items: ["e", "f"] }], { layout: "board" });
    expect(goFrom(board, "c", "down")).toBeNull();
    expect(goFrom(board, "c", "right")).toBe("d");
    expect(goFrom(board, "d", "right")).toBe("e");
  });

  it("takes the page beside along, and only when one is open", () => {
    expect(goTo(on("a", { peek: "a" }), flat, "b").peek).toBe("b");
    expect(goTo(on("a"), flat, "b").peek).toBeNull();
  });
});

describe("picking", () => {
  it("a run grows and shrinks from where it began and keeps what was picked before", () => {
    let s = on("b", { picked: new Set(["d"]) });
    s = run(s, flat, { type: "extend", to: "down" }, CAN)!.state;
    expect(picks(s)).toBe("bcd");
    s = run(s, flat, { type: "extend", to: "up" }, CAN)!.state;
    expect(picks(s)).toBe("bd");
    s = run(s, flat, { type: "extend", to: "up" }, CAN)!.state;
    expect(picks(s)).toBe("abd");
  });

  it("picks from the current row to a row clicked with Shift, headers left out", () => {
    expect(picks(pickTo(on("a"), grouped, "e"))).toBe("abe");
  });

  it("Ctrl+A picks what is in sight and keeps what was picked, and X on a header picks nothing", () => {
    expect(picks(run(on("a"), grouped, { type: "pick-all" }, CAN)!.state)).toBe("abe");
    expect(picks(run(on("a", { picked: new Set(["d"]) }), grouped, { type: "pick-all" }, CAN)!.state)).toBe("abde");
    expect(run(on("G2"), grouped, { type: "pick" }, CAN)).toBeNull();
  });

  it("Escape lets go of one thing at a time, and is left alone when there is nothing", () => {
    let s = on("a", { picked: new Set(["a"]), peek: "a" });
    s = letGo(s);
    expect([s.picked.size, s.peek, s.current]).toEqual([0, "a", "a"]);
    s = letGo(s);
    expect([s.peek, s.current]).toEqual([null, "a"]);
    s = letGo(s);
    expect(s.current).toBeNull();
    expect(run(s, flat, { type: "let-go" }, CAN)).toBeNull();
  });

  it("acts on the picked rows in the list's order, or else on the current one", () => {
    expect(subjects(on("a", { picked: new Set(["d", "b"]) }), flat)).toEqual(["b", "d"]);
    expect(subjects(on("a"), flat)).toEqual(["a"]);
    expect(subjects(on("G1"), grouped)).toEqual([]);
  });
});

describe("when the rows change", () => {
  it("the keys go to the row that takes the place of one that went, or the last", () => {
    const at = goTo(EMPTY, flat, "b");
    expect(settle(at, shapeOf(["a", "c", "d"]), flat).current).toBe("c");
    expect(settle(goTo(EMPTY, flat, "d"), shapeOf(["a", "b", "c"]), flat).current).toBe("c");
    expect(settle(at, shapeOf([]), flat).current).toBeNull();
  });

  it("follows a row that moved, and stands on the header of a group folded over it", () => {
    expect(settle(goTo(EMPTY, flat, "b"), shapeOf(["b", "a", "c", "d"]), flat)).toMatchObject({ current: "b", place: 0 });
    const folded = shapeOf([{ id: "G1", items: ["a", "b"], folded: true }]);
    expect(settle(on("b", { picked: new Set(["a"]) }), folded, shapeOf([{ id: "G1", items: ["a", "b"] }]))).toMatchObject({ current: "G1", picked: new Set(["a"]) });
  });

  it("stays among the rows left when one goes to a folded group, and takes the page beside along", () => {
    const was = shapeOf([{ id: "todo", items: ["a", "b", "c"] }, { id: "done", items: ["d"], folded: true }]);
    const ticked = (id: string, left: string[]) => shapeOf([{ id: "todo", items: left }, { id: "done", items: [id, "d"], folded: true }]);
    expect(settle(goTo(EMPTY, was, "b"), ticked("b", ["a", "c"]), was).current).toBe("c");
    expect(settle({ ...goTo(EMPTY, was, "c"), peek: "c" }, ticked("c", ["a", "b"]), was)).toMatchObject({ current: "b", peek: "b" });
    // The last one there: its group's empty header.
    const one = shapeOf([{ id: "todo", items: ["a"] }, { id: "done", items: ["d"], folded: true }]);
    expect(settle(goTo(EMPTY, one, "a"), ticked("a", []), one).current).toBe("todo");
  });

  it("goes along with a row that has another id now, and with the picks and the page beside", () => {
    const now = shapeOf(["b", "c", "d", "z"]);
    const wentTo = (id: string) => (id === "a" ? "z" : null);
    const was = on("a", { picked: new Set(["a", "b"]), peek: "a" });
    expect(settle(follow(was, now, wentTo), now, flat)).toMatchObject({ current: "z", place: 3, picked: new Set(["z", "b"]), peek: "z" });
    // One that is still there is not taken for another, nor one that went where the list does not show it.
    expect(follow(on("a"), flat, wentTo).current).toBe("a");
    expect(settle(follow(on("a"), shapeOf(["b", "c"]), wentTo), shapeOf(["b", "c"]), flat).current).toBe("b");
  });

  it("drops picked rows that are gone, so no action reaches what is not shown", () => {
    expect(picks(settle(on("a", { picked: new Set(["a", "b"]) }), shapeOf(["a", "c"]), flat))).toBe("a");
  });
});

it("finds a row by its first letters, and the next one with the same letter again", () => {
  const names: Record<string, string> = { a: "Apple", b: "Berry", c: "Banana", d: "Cherry" };
  const find = (current: string | null, typed: string) => findRow(flat, current, typed, (id) => names[id]!);
  expect(find("a", "b")).toBe("b");
  expect(find("b", "b")).toBe("c");
  expect(find("b", "ba")).toBe("c");
  expect(find("a", "z")).toBeNull();
});
