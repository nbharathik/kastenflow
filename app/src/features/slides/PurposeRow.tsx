// What a new deck is for: one row of choices, and the slides the chosen one starts with, drawn small in the look that is picked.

import { DeckEngine, UNTITLED, deckPurposes, loadSlides } from "@kasten-slides/wasm";
import type { Deck, Purpose } from "@kasten-slides/wasm";
import { type KeyboardEvent, memo, useEffect, useState } from "react";

import { useWorkspace } from "../workspace/store";
import { DeckThumb } from "./DeckThumb";
import { MINE, leaveTitleEmpty } from "./make-deck";
import { deckFromTemplate } from "./templates";

/** The purposes the engine knows; none until it is loaded. */
function usePurposes(): Purpose[] {
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  useEffect(() => {
    let live = true;
    void loadSlides().then(
      () => live && setPurposes(deckPurposes()),
      () => {
        // Without the engine only a blank deck is offered, and making it says what is wrong.
      },
    );
    return () => {
      live = false;
    };
  }, []);
  return purposes;
}

/** Blank and the purposes, one picked at a time: one stop for Tab, and the arrows pick the next. */
export function PurposeRow({ value, onPick }: { value: string | undefined; onPick(purpose: string | undefined): void }) {
  const choices: { name: string | undefined; label: string }[] = [{ name: undefined, label: "Blank" }, ...usePurposes()];
  const chosen = choices.findIndex((choice) => choice.name === value);
  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = Math.max(chosen, 0);
    const to = { ArrowLeft: at - 1, ArrowUp: at - 1, ArrowRight: at + 1, ArrowDown: at + 1, Home: 0, End: choices.length - 1 }[event.key];
    if (to === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (to < 0 || to >= choices.length) return;
    onPick(choices[to]?.name);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };
  return (
    <div role="radiogroup" aria-label="What is it for?" onKeyDown={walk} className="flex flex-wrap items-center gap-1">
      {choices.map((choice, i) => (
        <button
          key={choice.label}
          type="button"
          role="radio"
          aria-checked={i === chosen}
          tabIndex={i === Math.max(chosen, 0) ? 0 : -1}
          onClick={() => onPick(choice.name)}
          className={`h-8 rounded-lg border px-2.5 text-13 outline-none transition focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none ${i === chosen ? "border-accent bg-accent/10 text-ink" : "border-line text-muted hover:bg-hover hover:text-ink"}`}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}

/** The deck that would be made for `purpose` in this look, without a name; the last one stays until the next is ready. */
function usePurposeDeck(purpose: string, template: string, { w, h }: { w: number; h: number }): Deck | null {
  const client = useWorkspace((s) => s.client);
  const [deck, setDeck] = useState<Deck | null>(null);
  useEffect(() => {
    let live = true;
    const make = async () => {
      await loadSlides();
      const own = template.startsWith(MINE) && client;
      const engine = own
        ? DeckEngine.open(await deckFromTemplate(client, template.slice(MINE.length), UNTITLED, false, purpose))
        : DeckEngine.create(UNTITLED, template, 1, { size: { w, h }, purpose });
      leaveTitleEmpty(engine);
      const made = engine.deck;
      engine.dispose();
      return made;
    };
    make().then(
      (made) => live && setDeck(made),
      // A template that cannot be read says so when the deck is made; there is nothing to draw of it.
      () => live && setDeck(null),
    );
    return () => {
      live = false;
    };
  }, [client, purpose, template, w, h]);
  return deck;
}

/** The slides a deck for `purpose` starts with, in order, each slot saying what goes there. */
export const PurposeStrip = memo(function PurposeStrip({ purpose, template, size }: { purpose: string; template: string; size: { w: number; h: number } }) {
  const deck = usePurposeDeck(purpose, template, size);
  if (!deck) return null;
  return (
    <ol aria-label="Slides it starts with" className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
      {deck.slides.map((slide, index) => (
        <li key={index} className="min-w-0">
          <div className="overflow-hidden rounded border border-line">
            <DeckThumb deck={deck} index={index} frame="deck" hints />
          </div>
          <span className="mt-1 line-clamp-2 text-12 text-muted">{asks(slide)}</span>
        </li>
      ))}
    </ol>
  );
});

/** What a slide asks for, in a size that can be read: the hint of its title, or else the one that says most. */
function asks(slide: Deck["slides"][number]): string {
  const title = slide.elements.find((element) => element.placeholder === "title")?.hint;
  return title ?? slide.elements.reduce((most, { hint }) => (hint && hint.length > most.length ? hint : most), "");
}
