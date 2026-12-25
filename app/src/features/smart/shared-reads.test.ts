// Smart blocks that ask for the same notes share one answer, which never
// outlives a change of the vault or a write.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultCall } from "./schema";
import { MAX_SHARED, SHARED_MS, SharedReads } from "./shared-reads";

const books: VaultCall = { kind: "query", args: { tag: "book" } };
const papers: VaultCall = { kind: "query", args: { tag: "paper" } };
const tick: VaultCall = { kind: "toggleTodo", args: { id: "n", index: 0 } };

let state = "1:1";
let asked = 0;
/** What the app answers: a new value each time it is really asked. */
const app = () => Promise.resolve(++asked);

beforeEach(() => {
  vi.useFakeTimers();
  state = "1:1";
  asked = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("shared reads", () => {
  it("asks the app once for the same question, on its way or just answered", async () => {
    const reads = new SharedReads(() => state);
    expect(await Promise.all([reads.ask(books, app), reads.ask({ ...books }, app)])).toEqual([1, 1]);
    expect(await reads.ask(books, app)).toBe(1);
    expect(await reads.ask(papers, app)).toBe(2);
    await vi.advanceTimersByTimeAsync(SHARED_MS);
    expect(await reads.ask(books, app)).toBe(3);
  });

  it("asks again after the vault changed, also while the old question is on its way", async () => {
    const reads = new SharedReads(() => state);
    let answerOld = (_: unknown) => {};
    const old = reads.ask(books, () => new Promise((done) => (answerOld = done)));
    state = "1:2";
    expect(await reads.ask(books, app)).toBe(1);
    answerOld("old");
    expect(await old).toBe("old");
    // The old answer's end does not take the new one away, nor does it come back.
    await vi.advanceTimersByTimeAsync(SHARED_MS - 1);
    expect(await reads.ask(books, app)).toBe(1);
  });

  it("gives a page what it has just written, before the vault's counter moves", async () => {
    const reads = new SharedReads(() => state);
    expect(await reads.ask(books, app)).toBe(1);
    let written = () => {};
    const write = reads.ask(tick, () => new Promise<void>((done) => (written = done)));
    // Read while the write runs: not given to whoever reads after it.
    expect(await reads.ask(books, app)).toBe(2);
    written();
    await write;
    expect(await reads.ask(books, app)).toBe(3);
    await expect(reads.ask(tick, () => Promise.reject(new Error("held")))).rejects.toThrow("held");
    expect(await reads.ask(books, app)).toBe(4);
  });

  it("does not hand one page's refusal to another, nor keep it", async () => {
    const reads = new SharedReads(() => state);
    const first = reads.ask(books, () => Promise.reject(new Error("not showing")));
    const second = reads.ask(books, app);
    await expect(first).rejects.toThrow("not showing");
    expect(await second).toBe(1);
    expect(await reads.ask(books, app)).toBe(2);
  });

  it("never shares what depends on the page that asks", async () => {
    const reads = new SharedReads(() => state);
    for (const call of [{ kind: "project" }, { kind: "read", args: { id: "n" } }, { kind: "search", args: { q: "x" } }] satisfies VaultCall[]) {
      const before = asked;
      await reads.ask(call, app);
      await reads.ask(call, app);
      expect(asked).toBe(before + 2);
    }
  });

  it("holds only so many answers", async () => {
    const reads = new SharedReads(() => state);
    const many = Array.from({ length: MAX_SHARED + 1 }, (_, i): VaultCall => ({ kind: "query", args: { tag: `t${i}` } }));
    await Promise.all(many.map((call) => reads.ask(call, app)));
    await reads.ask(many[0]!, app);
    expect(asked).toBe(MAX_SHARED + 1);
    await reads.ask(many[MAX_SHARED]!, app);
    expect(asked).toBe(MAX_SHARED + 2);
  });
});
