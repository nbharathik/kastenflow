// Deleting slides is not asked about, so what brings them back has to bring back everything: notes, comments, sections and the order.

import { describe, expect, it } from "vitest";

import { idsOf, openDeck } from "../filmstrip/test-support.ts";
import { deleteSlides } from "./delete-slides.ts";

async function talk() {
  const made = await openDeck({ slides: 6, sections: [{ title: "Results", at: 2 }], hidden: [3] });
  const ids = idsOf(made.session);
  made.session.slides.setNotes("Start with the question", ids[2]);
  made.engine.apply("add_deck_comment", { slide: ids[2]!, text: "Is this the right number?", author: "Ada", at: "2026-01-02T03:04:05Z" });
  return { ...made, ids };
}

describe("deleting slides", () => {
  it("is taken back by undo with the notes, the comments, the sections and the order as they were", async () => {
    const { session, ids } = await talk();
    const before = structuredClone({ slides: session.deck.slides, sections: session.deck.sections });
    session.selectSlides([ids[2]!, ids[3]!, ids[5]!]);
    expect(deleteSlides(session)).toBe(3);
    expect(idsOf(session)).toEqual([ids[0], ids[1], ids[4]]);
    session.undo();
    expect({ slides: session.deck.slides, sections: session.deck.sections }).toEqual(before);
    expect(session.deck.slides[2]!.comments).toHaveLength(1);
    expect(session.deck.slides[2]!.notes).toBe("Start with the question");
  });

  it("is said, with an Undo that does the same", async () => {
    const { session, host, ids } = await talk();
    const before = structuredClone(session.deck.slides);
    deleteSlides(session, [ids[1]!]);
    expect(host.notices).toEqual(["Deleted “Slide 2”"]);
    expect(host.lastUndo?.fits()).toBe(true);
    expect(host.lastUndo?.run()).toBe(true);
    expect(session.deck.slides).toEqual(before);
    // Pressed again it takes back nothing else.
    expect(host.lastUndo?.run()).toBe(false);
    expect(session.deck.slides).toEqual(before);
    deleteSlides(session, [ids[1]!, ids[2]!]);
    expect(host.notices.at(-1)).toBe("Deleted 2 slides");
  });

  it("has an Undo that never takes back something done since", async () => {
    const { session, host, ids } = await talk();
    deleteSlides(session, [ids[1]!]);
    session.slides.setNotes("Written after", ids[0]);
    expect(host.lastUndo?.fits()).toBe(false);
    expect(host.lastUndo?.run()).toBe(false);
    expect(session.deck.slides[0]!.notes).toBe("Written after");
    session.undo();
    session.undo();
    expect(idsOf(session)).toEqual(ids);
  });

  it("does not delete the last slides of a deck, and says no deletion", async () => {
    const { session, host, ids, errors } = await talk();
    expect(deleteSlides(session, ids)).toBe(0);
    expect(idsOf(session)).toEqual(ids);
    expect(host.notices).toEqual([]);
    expect(errors).toHaveLength(1);
  });
});

describe("moving slides", () => {
  it("is taken back by undo with everything as it was", async () => {
    const { session, ids } = await talk();
    const before = structuredClone({ slides: session.deck.slides, sections: session.deck.sections });
    session.slides.move([ids[2]!, ids[4]!], 0);
    expect(idsOf(session).slice(0, 2)).toEqual([ids[2], ids[4]]);
    session.undo();
    expect({ slides: session.deck.slides, sections: session.deck.sections }).toEqual(before);
  });
});
