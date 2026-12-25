import type { Slide } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { planOf } from "./plan.ts";
import { recordOf } from "./rehearsal.ts";
import { aboutHowLong, leftText, paceAt, paceText, talkPlan } from "./talk-pace.ts";

const slide = (id: string, extra: Partial<Slide> = {}): Slide => ({ id, layout: "blank", elements: [], ...extra });
const deck = { ...plainDeck([]).deck, slides: [slide("a"), slide("b", { steps: 1 }), slide("extra", { backup: true }), slide("c")] };
const plan = planOf(deck);
const MINUTE = 60_000;
const run = recordOf(deck, { totalMs: 10 * MINUTE, slides: [["a", 1], ["b", 6], ["c", 3]].map(([id, m]) => ({ id: String(id), ms: Number(m) * MINUTE, visits: 1, steps: [] })) }, 1);

describe("the plan of a talk", () => {
  it("is nothing without a length or a rehearsal, an even share with a length, and the rehearsal's shares with a run", () => {
    expect(talkPlan(plan, null)).toBeNull();
    expect(talkPlan(plan, 9 * MINUTE)?.parts.get("b")).toEqual({ start: 3 * MINUTE, end: 6 * MINUTE });
    expect(talkPlan(plan, null, run)).toMatchObject({ totalMs: 10 * MINUTE, rehearsed: true });
    expect(talkPlan(plan, 20 * MINUTE, run)?.parts.get("b")).toEqual({ start: 2 * MINUTE, end: 14 * MINUTE });
  });

  it("does not go by a run that stopped after the first slide", () => {
    const short = { ...run, totalMs: MINUTE, slides: run.slides.slice(0, 1) };
    expect(talkPlan(plan, null, short)).toBeNull();
    expect(talkPlan(plan, 9 * MINUTE, short)?.rehearsed).toBe(false);
  });
});

describe("the pace", () => {
  const nine = talkPlan(plan, 9 * MINUTE)!;
  it("is on time anywhere in a slide's own part, and says by how much it is off otherwise", () => {
    const word = (id: string, minutes: number, step = 0, steps = 0) => paceText(paceAt(nine, id, step, steps, minutes * MINUTE)!);
    expect([word("b", 3), word("b", 6), word("b", 6.4)]).toEqual(["On time", "On time", "On time"]);
    expect(word("c", 4)).toBe("2 minutes ahead");
    expect(word("a", 4)).toBe("1 minute behind");
    expect(word("a", 3.6)).toBe("1 minute behind");
    expect(word("a", 3.55, 0, 0)).toBe("1 minute behind");
    // With one of its two clicks still to come, half of the slide's part is to come too.
    expect(word("b", 6, 0, 1)).toBe("2 minutes behind");
  });

  it("says nothing on a backup slide, and how much is left or over", () => {
    expect(paceAt(nine, "extra", 0, 0, 0)).toBeNull();
    expect(leftText(9 * MINUTE, 90_000)).toBe("7:30 left");
    expect(leftText(MINUTE, 65_000)).toBe("0:05 over");
  });
});

describe("about how long a deck takes", () => {
  it("is the last run, else what the notes take to say, else not known", () => {
    expect(aboutHowLong(deck, run)).toEqual({ minutes: 10, rehearsed: true });
    expect(aboutHowLong(deck)).toBeNull();
    const noted = { ...deck, slides: [slide("a", { notes: "word ".repeat(390) })] };
    expect(aboutHowLong(noted)).toEqual({ minutes: 3, rehearsed: false });
  });
});
