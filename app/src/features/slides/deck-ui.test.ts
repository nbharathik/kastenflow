import type { UiSnapshot } from "@kasten-slides/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { addLiveDeck, deckUi, forgetDeckUi, keepDeckUi, resetDeckUi, wantAssistant } from "./deck-ui";

const snap = (over: Partial<UiSnapshot> = {}): UiSnapshot => ({ panel: null, view: "edit", slideId: "s1", slideSelection: ["s1"], selection: [], filmstripOpen: true, filmstripWidth: null, filmstripScroll: 0, ...over });

afterEach(resetDeckUi);

describe("how each deck's window was left", () => {
  it("keeps the latest state for each deck, apart from the others", () => {
    keepDeckUi("a.deck", snap({ dock: "ai", slideId: "s3" }));
    keepDeckUi("b.deck", snap());
    keepDeckUi("a.deck", snap({ dock: "ai", slideId: "s4", filmstripWidth: 260 }));
    expect(deckUi("a.deck")).toMatchObject({ slideId: "s4", filmstripWidth: 260 });
    expect(deckUi("b.deck")?.panel).toBeNull();
    expect(deckUi("c.deck")).toBeUndefined();
    forgetDeckUi("a.deck");
    expect(deckUi("a.deck")).toBeUndefined();
  });

  it("forgets the decks used longest ago past forty", () => {
    for (let n = 0; n < 45; n++) keepDeckUi(`d${n}.deck`, snap());
    expect(deckUi("d0.deck")).toBeUndefined();
    expect(deckUi("d4.deck")).toBeUndefined();
    expect(deckUi("d5.deck")).toBeDefined();
    expect(deckUi("d44.deck")).toBeDefined();
  });

  it("opens the assistant of a deck whose tab is shown now, or the next time it is", () => {
    const openDock = vi.fn();
    const forget = addLiveDeck("a.deck", "left", { openDock });
    wantAssistant("a.deck");
    expect(openDock).toHaveBeenCalledWith("ai");
    forget();
    keepDeckUi("a.deck", snap({ slideId: "s2" }));
    wantAssistant("a.deck");
    expect(deckUi("a.deck")).toMatchObject({ dock: "ai", slideId: "s2" });
    wantAssistant("new.deck");
    expect(deckUi("new.deck")?.dock).toBe("ai");
  });

  it("opens it in the pane the person is taken to, and in the one left when the other is closed", () => {
    const left = vi.fn();
    const right = vi.fn();
    const forgetLeft = addLiveDeck("a.deck", "left", { openDock: left });
    const forgetRight = addLiveDeck("a.deck", "right", { openDock: right });
    wantAssistant("a.deck", "left");
    expect([left.mock.calls.length, right.mock.calls.length]).toEqual([1, 0]);
    forgetRight();
    wantAssistant("a.deck");
    expect([left.mock.calls.length, right.mock.calls.length]).toEqual([2, 0]);
    forgetLeft();
  });
});
