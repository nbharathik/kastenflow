import type { Slide, TalkSlide } from "@kasten-slides/wasm";
import { describe, expect, it, vi } from "vitest";

import { lengthOf, nameOf, noteOf, reconcile, restAfter, SlideCache, slideAt, type Shown } from "./plan";

const one = (hash: string, over: Partial<TalkSlide> = {}): TalkSlide => ({ id: hash, section: 1, part: 0, parts: 1, kind: "slide", heading: hash, title: hash, nth: 1, look: null, shows: [], notes: "", firstBlock: 0, hash, ...over });
const slides = new Map<string, Slide>();
const slide = (hash: string): Slide => {
  if (!slides.has(hash)) slides.set(hash, { id: hash } as Slide);
  return slides.get(hash)!;
};
let last = 0;
const next = () => ++last;
const list = (before: Shown[], hashes: string) => reconcile(before, [...hashes].map((h, i) => one(h, { section: i })), [...hashes].map(slide), next);
const keys = (shown: Shown[]) => shown.map((s) => s.key);

describe("reconcile", () => {
  it("keeps the key of the slide being written, and the very objects of the others", () => {
    const a = list([], "abcd");
    const b = list(a, "abXd");
    expect(keys(b)).toEqual(keys(a));
    expect([b[0], b[1], b[3]]).toEqual([a[0], a[1], a[3]]);
    expect(b[0]).toBe(a[0]);
    expect(b[3]).toBe(a[3]);
    expect(b[2]).not.toBe(a[2]);
  });

  it("gives a new slide a new key wherever it comes, and leaves the rest theirs", () => {
    const a = list([], "abc");
    const b = list(a, "abNc");
    expect([b[0]!.key, b[1]!.key, b[3]!.key]).toEqual(keys(a));
    expect(keys(a)).not.toContain(b[2]!.key);
    expect(keys(list(b, "abc"))).toEqual(keys(a));
  });

  it("lets a slide that moved take its key along", () => {
    const a = list([], "abcd");
    const b = list(a, "acbd");
    expect(keys(b)).toEqual([a[0]!.key, a[2]!.key, a[1]!.key, a[3]!.key]);
  });

  it("never gives two slides that look the same one key", () => {
    const b = list(list([], "aab"), "aaab");
    expect(new Set(keys(b)).size).toBe(4);
  });
});

describe("the slide the caret is in", () => {
  const plan = [one("t", { section: 0, kind: "title" }), one("a", { section: 1, parts: 2 }), one("b", { section: 1, part: 1, parts: 2, firstBlock: 3 }), one("c", { section: 3 })];
  it("is the part of the section that shows the block", () => {
    expect(slideAt(plan, { section: 0, block: 4 })).toBe(0);
    expect(slideAt(plan, { section: 1, block: 0 })).toBe(1);
    expect(slideAt(plan, { section: 1, block: 2 })).toBe(1);
    expect(slideAt(plan, { section: 1, block: 5 })).toBe(2);
    expect(slideAt(plan, { section: 3, block: 0 })).toBe(3);
  });
  it("is the one before for a section without a slide, and the first of a page without any", () => {
    expect(slideAt(plan, { section: 2, block: 0 })).toBe(2);
    expect(slideAt([], { section: 2, block: 0 })).toBe(0);
  });
});

describe("SlideCache", () => {
  it("makes only what it has not made, and each picture once", () => {
    const make = vi.fn((missing: TalkSlide[]) => missing.map((m) => ({ id: m.hash }) as Slide));
    const cache = new SlideCache(make);
    const first = cache.slides([one("a"), one("b"), one("a")]);
    expect(make.mock.calls[0]![0].map((m) => m.hash)).toEqual(["a", "b"]);
    expect(first[0]).toBe(first[2]);
    const second = cache.slides([one("a"), one("c")]);
    expect(make.mock.calls[1]![0].map((m) => m.hash)).toEqual(["c"]);
    expect(second[0]).toBe(first[0]);
    cache.slides([one("a"), one("c")]);
    expect(make).toHaveBeenCalledTimes(2);
  });

  it("makes a slide again when the size of its picture is known", () => {
    const make = vi.fn((missing: TalkSlide[]) => missing.map((m) => ({ id: m.hash }) as Slide));
    const cache = new SlideCache(make);
    cache.slides([one("a")]);
    cache.slides([one("a")], () => "|4x3");
    expect(make).toHaveBeenCalledTimes(2);
  });

  it("lets the oldest go, never one that is shown", () => {
    const make = vi.fn((missing: TalkSlide[]) => missing.map((m) => ({ id: m.hash }) as Slide));
    const cache = new SlideCache(make);
    for (let i = 0; i < 300; i++) cache.slides([one("kept"), one(`n${i}`)]);
    make.mockClear();
    cache.slides([one("kept"), one("n299")]);
    expect(make).not.toHaveBeenCalled();
    cache.slides([one("n0")]);
    expect(make).toHaveBeenCalledTimes(1);
  });
});

it("reads a long page less often, and says quietly what a slide is", () => {
  expect(restAfter(2)).toBe(0);
  expect(restAfter(20)).toBe(100);
  expect(restAfter(500)).toBe(300);
  expect(noteOf(one("a"))).toBeNull();
  expect(noteOf(one("a", { kind: "section" }))).toBe("Section");
  expect(nameOf(one("a", { part: 1, parts: 2, heading: "Why" }), 4)).toBe("Slide 5, Why, 2 of 2");
});

it("says roughly how long the talk is", () => {
  expect(lengthOf([one("a"), one("b", { notes: "word ".repeat(390) })])).toBe("2 slides, about 3 min");
  expect(lengthOf([one("a"), one("b")])).toBe("2 slides, about 1 min");
});
