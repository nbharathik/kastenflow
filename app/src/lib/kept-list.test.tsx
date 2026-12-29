// A page's list is there in its first frame, for each vault its own, and is brought up to date in place.

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type KeptList, keepItems, readKeptList, useKeptList, writeKeptList } from "./kept-list";

interface Row {
  id: string;
  size: number;
}
const row = (id: string, size = 1): Row => ({ id, size });
const idOf = (item: Row) => item.id;
const read = (value: unknown): Row | null => {
  const { id, size } = (value ?? {}) as Partial<Row>;
  return typeof id === "string" && typeof size === "number" ? { id, size } : null;
};
const kept = (vault: string) => readKeptList({ name: "things", vault, read });

let frames: KeptList<Row>[] = [];
function Page({ live, vault }: { live: Row[] | null; vault: string | null }) {
  frames.push(useKeptList(live, { name: "things", vault, idOf, read }));
  return null;
}
const last = () => frames.at(-1)!;

beforeEach(() => {
  localStorage.clear();
  frames = [];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the first frame", () => {
  it("shows what was shown last time, and says that it is from then", () => {
    render(<Page live={[row("a"), row("b")]} vault="/one" />).unmount();
    frames = [];
    render(<Page live={null} vault="/one" />);
    expect(frames[0]).toEqual({ items: [row("a"), row("b")], total: 2, state: "kept" });
  });

  it("knows nothing the first time, without a vault, and for another vault", () => {
    render(<Page live={[row("a")]} vault="/one" />).unmount();
    for (const vault of ["/two", null]) {
      frames = [];
      render(<Page live={null} vault={vault} />).unmount();
      expect(frames[0]).toEqual({ items: [], total: 0, state: "none" });
    }
  });

  it("never shows one vault's rows in another, not for one frame", () => {
    writeKeptList("things", "/two", [row("z")]);
    const { rerender } = render(<Page live={[row("a")]} vault="/one" />);
    frames = [];
    rerender(<Page live={null} vault="/two" />);
    expect(frames.every(({ items }) => items.length === 1 && items[0]!.id === "z")).toBe(true);
  });
});

describe("another vault", () => {
  it("does not take the list of the one before for its own", () => {
    const old = [row("a")];
    const { rerender, unmount } = render(<Page live={old} vault="/one" />);
    rerender(<Page live={old} vault="/two" />);
    rerender(<Page live={old} vault="/two" />);
    expect(last()).toEqual({ items: [], total: 0, state: "none" });
    rerender(<Page live={[row("z")]} vault="/two" />);
    expect(last().items).toEqual([row("z")]);
    unmount();
    expect([kept("/one")!.items, kept("/two")!.items]).toEqual([[row("a")], [row("z")]]);
  });
});

describe("brought up to date", () => {
  it("in place: what says the same stays the same object", () => {
    writeKeptList("things", "/one", [row("a"), row("b")]);
    const { rerender } = render(<Page live={null} vault="/one" />);
    const [a, b] = last().items;
    rerender(<Page live={[row("a"), row("b", 2)]} vault="/one" />);
    expect(last().state).toBe("live");
    expect(last().items[0]).toBe(a);
    expect(last().items[1]).not.toBe(b);
    const now = last();
    rerender(<Page live={[row("a"), row("b", 2)]} vault="/one" />);
    expect(last().items).toBe(now.items);
    // The same answer read again draws nothing.
    expect(last()).toBe(now);
  });

  it("to nothing, when nothing is left", () => {
    writeKeptList("things", "/one", [row("a")]);
    const { rerender, unmount } = render(<Page live={null} vault="/one" />);
    rerender(<Page live={[]} vault="/one" />);
    expect(last()).toEqual({ items: [], total: 0, state: "live" });
    unmount();
    expect(kept("/one")).toEqual({ items: [], total: 0 });
  });

  it("gives back the same list for the same rows, and the new one when a row went", () => {
    const before = [row("a"), row("b")];
    expect(keepItems(before, [row("a"), row("b")], idOf)).toBe(before);
    expect(keepItems(before, [row("a")], idOf)).toEqual([row("a")]);
  });
});

describe("what is kept", () => {
  it("is the first rows and how many there are, and stays small", () => {
    writeKeptList("things", "/one", Array.from({ length: 300 }, (_, i) => row(`${i}`)));
    expect(kept("/one")!.items).toHaveLength(60);
    expect(kept("/one")!.total).toBe(300);
    writeKeptList("things", "/one", Array.from({ length: 50 }, (_, i) => row(`${i}`.padEnd(5000, "x"))));
    expect(localStorage.getItem("kasten.list:things:/one")!.length).toBeLessThan(41_000);
    expect(kept("/one")!.items.length).toBeGreaterThan(5);
  });

  it("is for the vaults opened last", () => {
    let at = 1000;
    vi.spyOn(Date, "now").mockImplementation(() => at++);
    for (let n = 1; n <= 8; n++) writeKeptList("things", `/${n}`, [row("a")]);
    expect([1, 2, 3, 8].map((n) => kept(`/${n}`) !== null)).toEqual([false, false, true, true]);
  });

  it("leaves out what it cannot read, and does without storage", () => {
    localStorage.setItem("kasten.list:things:/one", JSON.stringify({ at: 1, total: 3, rows: [row("a"), { id: 7 }, row("c")] }));
    expect(kept("/one")).toEqual({ items: [row("a"), row("c")], total: 2 });
    localStorage.setItem("kasten.list:things:/one", "{ nope");
    expect(kept("/one")).toBeNull();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(kept("/one")).toBeNull();
    expect(() => writeKeptList("things", "/one", [row("a")])).not.toThrow();
  });
});
