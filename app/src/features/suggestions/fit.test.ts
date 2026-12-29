import { describe, expect, it } from "vitest";

import { fitted, keeping, leaving, sameChange, together } from "./fit";

const BEFORE = "# Plan\n\nFirst.\n\nSecond.\n\nThird.\n\nLast.\n";
const AFTER = "# Plan\n\nFirst, better.\n\nSecond, better.\n\nThird.\n\nNew.\n\nLast.\n";

/** What the page says and what waits after a step, as the core leaves them. */
const step = (now: string, { body, rest }: { body: string | null; rest: string | null }) => ({ now: body ?? now, before: body ?? now, after: rest });

describe("a suggestion against the page as it is", () => {
  it("is decided one change after another, byte for byte", () => {
    let fit = fitted({ before: BEFORE, after: AFTER }, BEFORE);
    expect(fit.all.changes).toHaveLength(3);
    const one = step(BEFORE, keeping(fit, fit.all.changes[0]!));
    expect(one).toMatchObject({ now: BEFORE.replace("First.", "First, better."), after: AFTER });
    fit = fitted({ before: one.before, after: one.after! }, one.now);
    expect(fit.all.changes).toHaveLength(2);
    const two = step(one.now, leaving(fit, fit.all.changes[0]!));
    expect(two).toMatchObject({ now: one.now, after: AFTER.replace("Second, better.", "Second.") });
    fit = fitted({ before: two.before, after: two.after! }, two.now);
    expect(fit.all.changes).toHaveLength(1);
    expect(keeping(fit, fit.all.changes[0]!)).toEqual({ body: two.after, rest: null });
    expect(leaving(fit, fit.all.changes[0]!)).toEqual({ body: null, rest: null });
  });

  it("goes along with what the person writes elsewhere", () => {
    const now = BEFORE.replace("Last.", "Last, and mine.");
    const fit = fitted({ before: BEFORE, after: AFTER }, now);
    expect(fit).toMatchObject({ apart: 0 });
    expect(keeping(fit, null)).toEqual({ body: AFTER.replace("Last.", "Last, and mine."), rest: null });
  });

  it("never takes the person's words: a change to the same block no longer fits, and goes on waiting", () => {
    const now = BEFORE.replace("First.", "My own first.");
    const fit = fitted({ before: BEFORE, after: AFTER }, now);
    expect(fit.apart).toBe(1);
    expect(fit.all.changes).toHaveLength(2);
    const kept = keeping(fit, null);
    expect(kept.body).toBe(AFTER.replace("First, better.", "My own first."));
    expect(kept.rest).toBe(AFTER);
    // Leaving one out leaves that one alone.
    expect(leaving(fit, fit.all.changes[0]!).rest).toBe(AFTER.replace("Second, better.", "Second."));
  });

  it("does not suggest again what the page has already", () => {
    const now = BEFORE.replace("First.", "First, better.").replace("Last.", "New.\n\nLast.");
    const fit = fitted({ before: BEFORE, after: AFTER }, now);
    expect(fit).toMatchObject({ apart: 0 });
    expect(fit.all.changes).toHaveLength(1);
    expect(fit.all.after).toBe(AFTER);
  });

  it("shows a change that was held back in the place of the words written there", () => {
    const now = BEFORE.replace("First.", "My own first.");
    const fit = fitted({ before: BEFORE, after: BEFORE.replace("First.", "Theirs."), over: true }, now);
    expect(fit.all.after).toBe(BEFORE.replace("First.", "Theirs."));
    expect(fit.all.changes).toHaveLength(1);
  });

  it("finds a change again once others are decided", () => {
    const was = fitted({ before: BEFORE, after: AFTER }, BEFORE).all;
    const now = BEFORE.replace("First.", "First, better.");
    const all = fitted({ before: now, after: AFTER }, now).all;
    expect(sameChange(all, was.changes[2]!, was)).toBe(all.changes[1]);
    expect(sameChange(all, was.changes[0]!, was)).toBeUndefined();
  });

  it("is drawn with another agent's where they are to other blocks, and by itself where they are not", () => {
    const one = fitted({ before: BEFORE, after: BEFORE.replace("First.", "First, better.") }, BEFORE);
    const two = fitted({ before: BEFORE, after: BEFORE.replace("Third.", "Third, too.") }, BEFORE);
    const both = together([one, two])!;
    expect(both.all.changes.map((change) => both.owner.get(change)!.index)).toEqual([0, 1]);
    expect(both.owner.get(both.all.changes[1]!)!.change).toBe(two.all.changes[0]);
    expect(together([one, fitted({ before: BEFORE, after: BEFORE.replace("First.", "Another.") }, BEFORE)])).toBeNull();
  });
});
