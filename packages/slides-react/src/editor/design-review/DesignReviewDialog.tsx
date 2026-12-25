import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX, type KeyboardEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { slideTitle } from "../dialogs/slide-title.ts";
import type { DialogProps } from "../dialogs/types.ts";
import { SlideThumb, useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { thumbHeight } from "../filmstrip/model.ts";
import { IconButton, TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useElementSize } from "../useElementSize.ts";
import { type DesignRow, THEME } from "./changes.ts";
import { type Decision, designWatch } from "./watch.ts";
import { changeWords, saysTheSame, wordChange } from "./words.ts";
import "./design-review.css";

const GAP = 16;
/** A thumbnail's width where the window's is not known yet. */
const USUAL = 420;

const numberIn = (deck: Deck, id: string): number => deck.slides.findIndex((slide) => slide.id === id) + 1;

/** What a row is called: the number its slide has now, or had. */
function nameOf(row: DesignRow, before: Deck, after: Deck): string {
  if (row.id === THEME) return "Theme";
  return `Slide ${numberIn(after, row.id) || numberIn(before, row.id)}`;
}

const STATE_WORDS: Readonly<Record<Decision, string>> = { kept: "kept", undone: "undone" };

/**
 * What a new design changed, a slide at a time: before and after, whether any word or number changed, and Keep or Undo for it. Undo puts the
 * slide back at once, and Keep brings the new design back. Closing keeps what was not undone.
 */
export function DesignReviewDialog({ session, onClose }: DialogProps): JSX.Element {
  const watch = designWatch(session);
  const { decks, rows, decisions, touched, moved } = useSyncExternalStore(watch.subscribe, watch.getSnapshot);
  const imageUrl = useImageUrl(session);
  const [at, setAt] = useState(0);
  const pair = useRef<HTMLDivElement>(null);
  const { w } = useElementSize(pair);
  const keep = useRef<HTMLButtonElement>(null);
  const undo = useRef<HTMLButtonElement>(null);

  const index = Math.min(at, Math.max(rows.length - 1, 0));
  const row = rows[index];
  const change = useMemo(() => (row && row.id !== THEME ? wordChange(row.before, row.after) : null), [row]);
  // What a design may not do, it did: undoing is what the first press of Enter does.
  const suspect = change !== null && !saysTheSame(change);

  const rowId = row?.id;
  useEffect(() => {
    if (rowId !== undefined) (suspect ? undo : keep).current?.focus();
  }, [rowId, suspect]);

  const close = (): void => {
    watch.finish();
    onClose();
  };
  const go = (by: number): void => setAt(Math.min(Math.max(index + by, 0), rows.length - 1));
  const decide = (decision: Decision): void => {
    if (!row || !watch.decide(row.id, decision)) return;
    // On to the next one nobody has decided about, round to the start; the last one stays in view.
    const open = [...rows.slice(index + 1), ...rows.slice(0, index)].find((r) => !decisions.has(r.id));
    if (open) setAt(rows.indexOf(open));
  };
  const undoAll = (): void => {
    if (!watch.undoAll()) return;
    session.host.notify?.("The deck is as it was. Undo brings the new design back.");
    onClose();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const act = { ArrowLeft: () => go(-1), ArrowUp: () => go(-1), ArrowRight: () => go(1), ArrowDown: () => go(1), k: () => decide("kept"), u: () => decide("undone") }[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!act) return;
    event.preventDefault();
    act();
  };

  const decided = rows.every((r) => decisions.has(r.id));
  const footer = (
    <>
      <TextButton onClick={undoAll} disabled={!decks}>
        Undo all
      </TextButton>
      <TextButton onClick={close}>{decided ? "Done" : decisions.size > 0 ? "Keep the rest" : "Keep all"}</TextButton>
    </>
  );
  const width = w > 0 ? Math.floor((w - GAP) / 2) : USUAL;
  const side = (label: string, deck: Deck, slide: Slide | null, none: string): JSX.Element => (
    <figure className="ks-dr-side">
      <figcaption>{label}</figcaption>
      {slide ? (
        <span className="ks-dr-thumb">
          <SlideThumb deck={deck} slide={slide} number={Math.max(1, numberIn(deck, slide.id))} count={deck.slides.length} width={width} imageUrl={imageUrl} />
        </span>
      ) : (
        <span className="ks-dr-none" style={{ width, height: thumbHeight(deck.size, width) }}>
          {none}
        </span>
      )}
    </figure>
  );
  const decision = row ? decisions.get(row.id) : undefined;

  return (
    <Dialog title="Review the new design" width={960} onClose={close} footer={footer}>
      <div className="ks-dr" onKeyDown={onKeyDown}>
        {row && decks ? (
          <>
            <div className="ks-dr-strip" role="group" aria-label="What changed">
              {rows.map((r, i) => {
                const state = decisions.get(r.id);
                const name = nameOf(r, decks.before, decks.after);
                return (
                  <button key={r.id} type="button" className="ks-btn ks-dr-tab" aria-current={i === index} aria-label={state ? `${name}, ${STATE_WORDS[state]}` : name} onClick={() => setAt(i)}>
                    {r.id === THEME ? name : name.replace("Slide ", "")}
                    <span className="ks-dr-state">{state ? <Icon name={state === "kept" ? "check" : "undo-2"} size={12} /> : null}</span>
                  </button>
                );
              })}
            </div>
            <div className="ks-dr-head">
              <h3 aria-live="polite">{row.id === THEME ? "Theme" : `${nameOf(row, decks.before, decks.after)}: ${slideTitle((row.after ?? row.before)!)}`}</h3>
              <IconButton icon="chevron-left" label="Previous" keys="←" disabled={index === 0} onClick={() => go(-1)} />
              <IconButton icon="chevron-right" label="Next" keys="→" disabled={index === rows.length - 1} onClick={() => go(1)} />
            </div>
            <div ref={pair} className="ks-dr-pair">
              {side("Before", decks.before, row.before, "This slide is new")}
              {side("After", decks.after, row.after, "This slide was removed")}
            </div>
            <div className="ks-dr-foot">
              <p className={suspect ? "is-suspect" : undefined}>
                {change ? changeWords(change) : "The theme is that of every slide."}
                {touched.has(row.id) ? " You changed this slide too: Undo takes that back as well." : ""}
              </p>
              <button ref={keep} type="button" className={`ks-btn ks-text-btn${suspect ? "" : " is-primary"}`} aria-pressed={decision === "kept"} aria-keyshortcuts="K" onClick={() => decide("kept")}>
                Keep
              </button>
              <button ref={undo} type="button" className={`ks-btn ks-text-btn${suspect ? " is-primary" : ""}`} aria-pressed={decision === "undone"} aria-keyshortcuts="U" onClick={() => decide("undone")}>
                Undo
              </button>
            </div>
          </>
        ) : null}
        {moved || !row ? <p className="ks-dr-note">{moved ? "Slides were moved too. Undo all puts them back in their places." : "There is nothing to review."}</p> : null}
      </div>
    </Dialog>
  );
}
