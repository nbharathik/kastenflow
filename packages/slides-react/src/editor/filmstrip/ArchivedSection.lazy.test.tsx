import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EAGER } from "./ArchivedSection.tsx";
import { setup } from "./list-support.tsx";
import { idsOf } from "./test-support.ts";

/** A page that can tell what is in view, with the test saying when something comes into it. */
class Watcher {
  static all: Watcher[] = [];
  targets = new Set<Element>();
  constructor(private readonly tell: (entries: { isIntersecting: boolean; target: Element }[]) => void) {
    Watcher.all.push(this);
  }
  observe(node: Element): void {
    this.targets.add(node);
  }
  disconnect(): void {
    this.targets.clear();
  }
  unobserve(node: Element): void {
    this.targets.delete(node);
  }
  come(): void {
    this.tell([...this.targets].map((target) => ({ isIntersecting: true, target })));
  }
}

beforeEach(() => {
  Watcher.all = [];
  vi.stubGlobal("IntersectionObserver", Watcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const drawn = () => document.querySelectorAll(".ks-fs-archived .ks-thumb").length;

describe("a long archive", () => {
  it("draws the first few slides when it is opened and the rest as they come into view", async () => {
    const { session } = await setup({ slides: 15 });
    const ids = idsOf(session);
    act(() => session.slides.archive(ids.slice(1, 13)));
    fireEvent.click(screen.getByRole("button", { name: "Archived (12)" }));
    expect(document.querySelectorAll(".ks-fs-archived")).toHaveLength(12);
    expect(drawn()).toBe(EAGER);
    // The two beyond them wait, each with its place kept at the right height.
    const waiting = Watcher.all.filter((w) => w.targets.size > 0);
    expect(waiting).toHaveLength(2);
    expect(document.querySelectorAll<HTMLElement>(".ks-fs-archived-lazy:empty")).toHaveLength(2);
    act(() => waiting[0]!.come());
    expect(drawn()).toBe(EAGER + 1);
    act(() => waiting[1]!.come());
    expect(drawn()).toBe(EAGER + 2);
  });

  it("draws a short archive at once", async () => {
    const { session } = await setup({ slides: 5 });
    const ids = idsOf(session);
    act(() => session.slides.archive(ids.slice(1, 4)));
    fireEvent.click(screen.getByRole("button", { name: "Archived (3)" }));
    expect(drawn()).toBe(3);
    expect(Watcher.all).toHaveLength(0);
  });
});
