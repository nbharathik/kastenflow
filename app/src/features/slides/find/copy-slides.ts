// Slides of one deck copied into another, or into a new one. Pictures, data and animations are files of the vault that every deck reads by
// their path, so they come along by name. The deck copied into changes once, and one undo takes it back.

import { addingOf, clipOf, looksOtherwise } from "@kasten-slides/react/slides-clip";
import { type Deck, DeckEngine, type Slide, loadSlides } from "@kasten-slides/wasm";

import type { VaultClient } from "../../../lib/vault/types";
import { NoLongerFits } from "../../workspace/take-back";
import type { UndoAction } from "../../workspace/undo";
import { useDecks } from "../store";
import { changeDeck, readDeckNow } from "./change-deck";
import { KEPT, asItWas } from "./kept-slide";
import type { SlideRef } from "./slide-ref";

/** Whose look a copied slide has: that of the deck it goes to, or the one it has where it is. */
export type CopyLook = "deck" | "own";
export type CopyTarget = { deck: string } | { newDeck: string; project?: string | null };

export interface Copied {
  path: string;
  /** The ids the copies have, in order. */
  slides: string[];
  undo: UndoAction;
}

/** The mark of the script that made a slide: a run of that script beside its deck replaces it. */
const SCRIPT = "x-script";

type WithMarks = Slide & { [KEPT]?: unknown; [SCRIPT]?: unknown };

/** Slides that stand one after another in the list and are of one deck. */
export interface Run {
  path: string;
  deck: Deck;
  ids: string[];
}

const nameOf = (ref: SlideRef): string => (ref.title ? `“${ref.title}”` : `Slide ${ref.number}`);

/** The slides asked for, read from their decks as they are now. Throws when one is gone: a copy is all of them or none. */
export async function runsOf(client: VaultClient, refs: readonly SlideRef[]): Promise<Run[]> {
  const decks = new Map<string, Deck>();
  for (const path of new Set(refs.map((ref) => ref.deck))) decks.set(path, await readDeckNow(client, path));
  const runs: Run[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    const deck = decks.get(ref.deck)!;
    if (seen.has(`${ref.deck}\n${ref.slide}`)) continue;
    seen.add(`${ref.deck}\n${ref.slide}`);
    if (!deck.slides.some((slide) => slide.id === ref.slide)) throw new Error(`${nameOf(ref)} is no longer in “${deck.title}”.`);
    // A kept slide nobody changed is copied as it was where it comes from.
    const before = asItWas(deck, ref.slide);
    const last = runs.at(-1);
    if (before) runs.push({ path: ref.deck, deck: before, ids: [ref.slide] });
    else if (last?.deck === deck) last.ids.push(ref.slide);
    else runs.push({ path: ref.deck, deck, ids: [ref.slide] });
  }
  return runs;
}

/** The slides `ids` in that order, without what belongs to the deck they are in. */
function taken(deck: Deck, ids: readonly string[], keepScripts = false): Slide[] {
  return ids.map((id) => {
    const slide = structuredClone(deck.slides.find((one) => one.id === id)!) as WithMarks;
    delete slide[KEPT];
    // In another deck the mark names a script that is not beside it, or another one of that name, which would then replace the copy.
    if (!keepScripts) delete slide[SCRIPT];
    delete (slide as { comments?: unknown }).comments;
    return slide;
  });
}

/** The operations that add the runs to `deck` in order, after `after` or at the end, and the ids the slides get. */
export function adding(deck: Deck, runs: readonly Run[], look: CopyLook, after?: string) {
  const ids = new Set(deck.slides.map((slide) => slide.id));
  const made: string[] = [];
  // Each run goes after the same slide, so with a place given the last goes in first.
  const operations = runs.map((run) => {
    const whole = clipOf(run.deck, run.ids)!;
    const slides = taken(run.deck, run.ids);
    // Without the slide above it, a backup slide would hide under one it has nothing to do with.
    delete (slides[0] as { backup?: boolean }).backup;
    const clip = { ...whole, sections: [], slides };
    const { operation, renamed } = addingOf(deck, clip, { ...(after ? { after } : {}), ownLook: look === "own" && looksOtherwise(clip.look, deck), taken: ids });
    made.push(...run.ids.map((id) => renamed.get(id)!));
    return operation;
  });
  return { operations: after ? operations.reverse() : operations, value: made };
}

const countOf = (count: number): string => (count === 1 ? "1 slide" : `${count} slides`);
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The text of a new deck of these slides: it has the look of the deck the first is from. */
function newDeckOf(runs: readonly Run[], title: string, look: CopyLook): { text: string; slides: string[]; scripts?: string } {
  const [first, ...rest] = runs as [Run, ...Run[]];
  // All of one deck: as in a duplicate, slides that a script made keep their mark and the scripts come beside the copy.
  const slides = taken(first.deck, first.ids, rest.length === 0) as WithMarks[];
  const scripts = slides.some((slide) => slide[SCRIPT] !== undefined);
  delete (slides[0] as { backup?: boolean }).backup;
  const { [KEPT]: _kept, archive: _archive, ...deck } = first.deck as Deck & { [KEPT]?: unknown };
  // The chosen runs of slides to show name slides that are not here.
  const { shows: _shows, ...present } = first.deck.present;
  const engine = DeckEngine.fromTemplate(JSON.stringify({ ...deck, present, slides, sections: [] }), title, true);
  try {
    const { operations, value } = adding(engine.deck, rest, look);
    if (operations.length > 0) engine.applyBatch(operations);
    return { text: engine.save(), slides: [...first.ids, ...value], ...(scripts ? { scripts: first.path } : {}) };
  } finally {
    engine.dispose();
  }
}

/** Copies `refs` and says how to take it back. `after` is the slide of the target they go after (at the end when left out). */
export async function copySlides(client: VaultClient, refs: readonly SlideRef[], target: CopyTarget, look: CopyLook, options: { after?: string } = {}): Promise<Copied> {
  if (refs.length === 0) throw new Error("There is no slide to copy.");
  await loadSlides();
  const runs = await runsOf(client, refs);
  if ("deck" in target) {
    const { value, undo } = await changeDeck(client, target.deck, `copy ${countOf(refs.length)} in`, (deck) => adding(deck, runs, look, options.after));
    return { path: target.deck, slides: value, undo };
  }
  const title = oneLine(target.newDeck);
  const { text, slides, scripts } = newDeckOf(runs, title, look);
  const path = await client.createDeck(title, target.project ?? null, text, scripts);
  void useDecks.getState().load();
  const untouched = async () => (await readText(client, path)) === text;
  return {
    path,
    slides,
    undo: {
      fits: untouched,
      run: async () => {
        if (!(await untouched())) throw new NoLongerFits("The new deck changed since");
        await client.trash(path);
        void useDecks.getState().load();
        return true;
      },
    },
  };
}

const readText = async (client: VaultClient, path: string): Promise<string | null> => (await client.deck(path).catch(() => null))?.text ?? null;

/** Copies slides into a deck, or into a new one, and answers where they are. */
export async function copySlidesTo(client: VaultClient, refs: SlideRef[], target: CopyTarget, look: CopyLook): Promise<{ path: string; slides: string[] }> {
  const { path, slides } = await copySlides(client, refs, target, look);
  return { path, slides };
}
