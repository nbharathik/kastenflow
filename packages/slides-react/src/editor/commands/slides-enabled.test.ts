import { describe, expect, it } from "vitest";

import { idsOf, openDeck } from "../filmstrip/test-support.ts";
import { commandOf, isEnabled } from "./index.ts";

async function setup() {
  const made = await openDeck({ slides: 4 });
  const context = { session: made.session, ui: made.ui };
  const ids = idsOf(made.session);
  return {
    ...made,
    ids,
    pick: (...places: number[]) => made.session.selectSlides(places.map((place) => ids[place]!)),
    can: (id: string) => isEnabled(commandOf(id), context),
  };
}

describe("when a slide may be deleted or made a backup", () => {
  it("does not offer to delete every slide, which a deck refuses, but does for all but one", async () => {
    const t = await setup();
    t.pick(0, 1, 2, 3);
    expect(t.can("slide.delete")).toBe(false);
    t.pick(1, 2, 3);
    expect(t.can("slide.delete")).toBe(true);
    t.pick(2);
    expect(t.can("slide.delete")).toBe(true);
  });

  it("does not offer a backup slide when the first slide is among those picked, wherever it comes in the picking", async () => {
    const t = await setup();
    t.pick(2, 0);
    expect(t.can("slide.backup")).toBe(false);
    t.pick(0, 2);
    expect(t.can("slide.backup")).toBe(false);
    t.pick(1, 2);
    expect(t.can("slide.backup")).toBe(true);
  });
});
