// Where the slide on show, the selection, the group gone into and the table cells picked stand when the deck under them changes:
// after an operation (`followChange`) or when the deck is replaced by a file's text (`followLoad`). Pure functions of the state, so
// the session only applies what they answer.

import type { Changes, Deck } from "@kasten-slides/wasm";

import { cellsAfter, isTableIn, sameSelection } from "../table/cells.ts";
import { scopeOf, validPath } from "./scope.ts";
import type { EditorState } from "./types.ts";

export const same = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** The parts of the state that follow the deck. */
export type Followed = Pick<EditorState, "slideId" | "inside" | "selection" | "slideSelection" | "editing" | "cells">;

/** The engine changed `before`'s deck into `deck` by `changes` (`replaying` while undo or redo runs): keep the person's place sensible. */
export function followChange(before: EditorState, deck: Deck, changes: Changes, replaying: "undo" | "redo" | null): Followed {
  let slideId = before.slideId;
  if (!deck.slides.some((s) => s.id === slideId)) {
    const was = before.deck.slides.findIndex((s) => s.id === slideId);
    // The slide after a deleted one takes its place. An undo took away a slide that was added: back to the one it was added after.
    const at = replaying === "undo" ? was - 1 : was;
    slideId = deck.slides[Math.min(Math.max(at, 0), deck.slides.length - 1)]?.id ?? "";
  } else if (replaying && !(slideId in changes.slides)) {
    // Undo and redo show what they changed.
    const shown = deck.slides.find((s) => s.id in changes.slides && changes.slides[s.id]);
    if (shown) slideId = shown.id;
  }
  const shown = deck.slides.find((s) => s.id === slideId);
  // Going into a group holds only while the group is there; on another slide it is gone.
  const into = slideId === before.slideId ? validPath(shown, before.inside) : [];
  const inside = same(into, before.inside) ? before.inside : into;
  const onSlide = new Set(scopeOf(shown, inside).map((e) => e.id));
  const kept = slideId === before.slideId ? before.selection.filter((id) => onSlide.has(id)) : [];
  const picked = slideId === before.slideId ? cellsAfter(before.cells, kept, scopeOf(shown, inside)) : null;
  const cells = sameSelection(picked, before.cells) ? before.cells : picked;
  // A table is edited a cell at a time: with no cell picked there is nothing open.
  const editing = slideId === before.slideId && before.editing && onSlide.has(before.editing) && (cells !== null || !isTableIn(shown, before.editing)) ? before.editing : null;
  const alive = new Set(deck.slides.map((s) => s.id));
  const slides = before.slideSelection.filter((id) => alive.has(id));
  const slideSelection = slideId === before.slideId ? (slides.includes(slideId) ? slides : [slideId, ...slides]) : [slideId];
  return {
    slideId,
    inside,
    selection: same(kept, before.selection) ? before.selection : kept,
    slideSelection: same(slideSelection, before.slideSelection) ? before.slideSelection : slideSelection,
    editing,
    cells,
  };
}

/**
 * The deck was replaced by a file's text: what is selected stays selected where it is still on the slide, so a change made outside (an
 * assistant's) does not lose the person's place. An open box that says the same as before stays open: the person may be writing in it, and
 * their next keys would go to the slide instead.
 */
export function followLoad(before: EditorState, deck: Deck): Followed {
  const slideId = deck.slides.some((s) => s.id === before.slideId) ? before.slideId : (deck.slides[0]?.id ?? "");
  const loaded = deck.slides.find((s) => s.id === slideId);
  const inside = slideId === before.slideId ? validPath(loaded, before.inside) : [];
  const onSlide = new Set(scopeOf(loaded, inside).map((e) => e.id));
  const kept = slideId === before.slideId ? before.selection.filter((id) => onSlide.has(id)) : [];
  const cells = slideId === before.slideId ? cellsAfter(before.cells, kept, scopeOf(loaded, inside)) : null;
  const asItWas = (id: string): boolean => {
    const [was, now] = [before.deck.slides.find((s) => s.id === slideId), loaded].map((slide) => scopeOf(slide, inside).find((e) => e.id === id));
    return now !== undefined && JSON.stringify(was) === JSON.stringify(now);
  };
  return {
    slideId,
    inside,
    selection: same(kept, before.selection) ? before.selection : kept,
    slideSelection: [slideId],
    editing: slideId === before.slideId && before.editing !== null && asItWas(before.editing) ? before.editing : null,
    cells,
  };
}
