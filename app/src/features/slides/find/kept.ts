// Slides kept for use again: the slides of an ordinary deck of the vault, made when the first is kept and known by a mark in its file, so it
// can be renamed, opened and edited like any. A kept slide wears the look it had. Changing one changes no deck it went to.

import { looksOtherwise, themeOfSlides } from "@kasten-slides/react/slides-clip";
import { type Deck, DeckEngine, type Slide, loadSlides } from "@kasten-slides/wasm";

import type { DeckInfo, VaultClient } from "../../../lib/vault/types";
import { slideTitle } from "../../review/deck/deck-changes";
import { NoLongerFits } from "../../workspace/take-back";
import type { UndoAction } from "../../workspace/undo";
import { useDecks } from "../store";
import { type Plan, changeDeck, readDeckNow } from "./change-deck";
import { type Run, adding, runsOf } from "./copy-slides";
import { KEPT, type KeptMark, markOf, signOf, withMark } from "./kept-slide";
import type { SlideRef } from "./slide-ref";

/** What the deck is called until somebody renames it. */
export const KEPT_TITLE = "Kept slides";

export interface KeptSlide {
  ref: SlideRef;
  name: string;
  /** The deck it was kept from, when it is known. */
  from: { deck: string; deckTitle: string; slide: string } | null;
}

/** The deck of kept slides among `decks`; the oldest path when a copy of it was made. */
export const keptDeckOf = (decks: readonly DeckInfo[]): DeckInfo | undefined => decks.filter((deck) => deck.kept && !deck.problem).sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))[0];

/** What the deck of kept slides holds, in its order. One that somebody put there by hand goes by its title. */
export function keptIn(path: string, deck: Deck): KeptSlide[] {
  return deck.slides.map((slide, at) => {
    const mark = markOf(slide);
    const name = mark?.name || slideTitle(slide);
    return { ref: { deck: path, slide: slide.id, title: name, deckTitle: deck.title, number: at + 1, of: deck.slides.length }, name, from: mark?.from ?? null };
  });
}

const cleanName = (name: string): string => name.replace(/\s+/g, " ").trim().slice(0, 120);

/** What each slide of the runs is to say of itself once it is in the deck `kept`, worked out on a copy of it: the slides as they will stand there, with their marks. */
function marked(kept: Deck, runs: readonly Run[], names: readonly (string | undefined)[], operations: ReturnType<typeof adding>["operations"], ids: readonly string[]): Slide[] {
  const probe = DeckEngine.open(JSON.stringify(kept));
  try {
    probe.applyBatch(operations);
    const landed = DeckEngine.open(probe.save());
    try {
      const sources = runs.flatMap((run) => run.ids.map((id) => ({ run, slide: run.deck.slides.find((one) => one.id === id)! })));
      return ids.map((id, at) => {
        const { run, slide } = sources[at]!;
        const stands = landed.deck.slides.find((one) => one.id === id)!;
        const look = themeOfSlides(run.deck, [slide]);
        const { comments: _comments, ...was } = structuredClone(slide) as Slide & { comments?: unknown };
        const mark: KeptMark = {
          name: cleanName(names[at] ?? "") || slideTitle(slide),
          at: Date.now(),
          from: { deck: run.path, deckTitle: run.deck.title, slide: slide.id },
          // Only a slide whose look had to be written out has to remember how it was.
          ...(looksOtherwise({ deck: run.deck.id, theme: look }, kept) ? { was: { slide: was as Slide, theme: look, size: { w: run.deck.size.w, h: run.deck.size.h }, deck: run.deck.id }, sig: signOf(stands) } : {}),
        };
        return withMark(stands, mark);
      });
    } finally {
      landed.dispose();
    }
  } finally {
    probe.dispose();
  }
}

const keeping =
  (runs: readonly Run[], names: readonly (string | undefined)[]): Plan<string[]> =>
  (deck) => {
    const { operations, value } = adding(deck, runs, "own");
    return { operations: [...operations, ...marked(deck, runs, names, operations, value).map((slide) => ["put_slide", { slide }] as (typeof operations)[number])], value };
  };

export interface Kept {
  path: string;
  slides: string[];
  undo: UndoAction;
}

/** Keeps slides for use again, each under its name in `names` or its title. Makes the deck they are kept in when there is none. */
export async function keepSlides(client: VaultClient, refs: readonly SlideRef[], names: readonly (string | undefined)[] = []): Promise<Kept> {
  await loadSlides();
  const [decks, runs] = await Promise.all([client.decks(), runsOf(client, refs)]);
  const deck = keptDeckOf(decks);
  if (refs.some((ref) => ref.deck === deck?.path)) throw new Error("That slide is among the kept ones already.");
  const plan = keeping(runs, names);
  if (deck) {
    const { value, undo } = await changeDeck(client, deck.path, `keep ${refs.length === 1 ? "a slide" : `${refs.length} slides`}`, plan);
    return { path: deck.path, slides: value, undo };
  }
  const { text, slides } = firstDeck(plan);
  const path = await client.createDeck(KEPT_TITLE, null, text);
  void useDecks.getState().load();
  return { path, slides, undo: trashing(client, path, text) };
}

/** The text of a new deck of kept slides that holds what `plan` adds. */
function firstDeck(plan: Plan<string[]>): { text: string; slides: string[] } {
  const engine = DeckEngine.create(KEPT_TITLE);
  try {
    const opening = engine.deck.slides.map((slide) => slide.id);
    const { operations, value } = plan(engine.deck);
    engine.applyBatch([...operations, ["delete_slides", { ids: opening }]]);
    const whole = DeckEngine.open(JSON.stringify({ ...engine.deck, [KEPT]: true }));
    try {
      return { text: whole.save(), slides: value };
    } finally {
      whole.dispose();
    }
  } finally {
    engine.dispose();
  }
}

/** Takes the deck away again that was just made, while it is as it was made. */
export function trashing(client: VaultClient, path: string, text: string): UndoAction {
  const untouched = async () => (await client.deck(path).catch(() => null))?.text === text;
  return {
    fits: untouched,
    run: async () => {
      if (!(await untouched())) throw new NoLongerFits("The deck changed since");
      await client.trash(path);
      void useDecks.getState().load();
      return true;
    },
  };
}

/** Gives a kept slide another name. */
export async function renameKept(client: VaultClient, { ref, name: was, from }: KeptSlide, to: string): Promise<UndoAction | null> {
  const name = cleanName(to);
  if (!name || name === was) return null;
  const { undo } = await changeDeck(client, ref.deck, `rename the kept slide ${was}`, (deck) => {
    const slide = deck.slides.find((one) => one.id === ref.slide);
    if (!slide) throw new Error(`“${was}” is no longer kept.`);
    const mark = markOf(slide) ?? { at: Date.now(), from: from ?? { deck: ref.deck, deckTitle: deck.title, slide: slide.id } };
    return { operations: [["put_slide", { slide: withMark(slide, { ...mark, name }) }]], value: null };
  });
  return undo;
}

/** Takes slides out of the kept ones. With the last, the deck goes to the trash: a deck holds one slide at least. */
export async function takeOutKept(client: VaultClient, path: string, slides: readonly string[]): Promise<UndoAction> {
  const deck = await readDeckNow(client, path);
  if (deck.slides.every((slide) => slides.includes(slide.id))) {
    const trashed = await client.trash(path);
    void useDecks.getState().load();
    return {
      run: async () => {
        await client.restoreDeck(trashed);
        void useDecks.getState().load();
        return true;
      },
    };
  }
  const { undo } = await changeDeck(client, path, `take ${slides.length === 1 ? "a slide" : `${slides.length} slides`} out`, () => ({ operations: [["delete_slides", { ids: [...slides] }]], value: null }));
  return undo;
}
