import type { UiSnapshot } from "@kasten-slides/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { openVaultWindow } from "../workspace/vault-window";
import { addLiveDeck, deckUi, forgetDeckUi, keepDeckUi, leftAt, resetDeckUi, showSlideIn, wantAssistant } from "./deck-ui";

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

  it("keeps all of it for the forty decks used last, and only the slide of those before", () => {
    for (let n = 0; n < 45; n++) keepDeckUi(`d${n}.deck`, snap({ panel: "format", slideId: `s${n}` }));
    expect(deckUi("d0.deck")).toMatchObject({ panel: null, slideId: "s0" });
    expect(deckUi("d4.deck")?.panel).toBeNull();
    expect(deckUi("d5.deck")?.panel).toBe("format");
    expect(deckUi("d44.deck")?.panel).toBe("format");
  });

  it("knows the slide of each deck after a restart, for each vault apart", () => {
    openVaultWindow("/one");
    keepDeckUi("a.deck", snap({ slideId: "s7", panel: "format" }), 6);
    window.dispatchEvent(new Event("pagehide"));
    resetDeckUi();
    expect(leftAt("a.deck")).toEqual({ slide: "s7", at: 6 });
    expect(deckUi("a.deck")).toMatchObject({ slideId: "s7", panel: null });
    openVaultWindow("/two");
    expect(deckUi("a.deck")).toBeUndefined();
    openVaultWindow("/one");
    expect(leftAt("a.deck")?.slide).toBe("s7");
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

  it("shows a slide in each open editor of the deck, and says when there is none", () => {
    const goTo = vi.fn();
    const forget = addLiveDeck("a.deck", "left", { openDock: vi.fn() }, goTo);
    expect(showSlideIn("b.deck", "s2")).toBe(false);
    expect(showSlideIn("a.deck", "s2")).toBe(true);
    expect(goTo).toHaveBeenCalledWith("s2");
    forget();
    expect(showSlideIn("a.deck", "s2")).toBe(false);
  });
});
