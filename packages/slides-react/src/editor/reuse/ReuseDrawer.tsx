import { type JSX, type KeyboardEvent, type MouseEvent, useCallback, useDeferredValue, useId, useMemo, useRef, useState } from "react";

import type { DialogProps } from "../dialogs/types.ts";
import { useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { nearWindow, useScrollWindow } from "../filmstrip/useScrollWindow.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Segmented } from "../ui/Fields.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useEditorValue } from "../useEditor.ts";
import { type FoundSlide, findSlides, usedIn, usesOf } from "./find.ts";
import { useOtherDecks } from "./read-decks.ts";
import { rowsOf, step } from "./rows.ts";
import { Picture, SlideCard } from "./SlideCard.tsx";
import { type Look, takeSlides } from "./take.ts";
import "./reuse.css";

const WIDTH = 392;
/** Rows are drawn this far beyond what is in view. */
const AHEAD = 160;
const LOOKS: { value: Look; label: string; title: string }[] = [
  { value: "here", label: "This deck's look", title: "This deck's look" },
  { value: "was", label: "As it was", title: "As it was" },
];

const count = (n: number): string => (n === 1 ? "1 slide" : `${n} slides`);

/**
 * Slides of every other deck, found by their words and added to this one. It stands at the side, so the slide stays in view, and stays
 * open after adding. The search box and the list are one stop for Tab each; the slide the arrows are at is the list's own.
 */
export function ReuseDrawer({ session, onClose }: DialogProps): JSX.Element {
  const open = useEditorValue(session, (state) => state.deck);
  const { decks, state, retry } = useOtherDecks(session.host);
  const imageUrl = useImageUrl(session);
  const [query, setQuery] = useState("");
  const [look, setLook] = useState<Look>("here");
  const [picks, setPicks] = useState<ReadonlyMap<string, FoundSlide>>(new Map());
  const [active, setActive] = useState("");
  const [large, setLarge] = useState(false);
  const [added, setAdded] = useState<{ slides: number; revision: number } | null>(null);
  const revision = useEditorValue(session, (now) => now.revision);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const viewport = useScrollWindow(scroller);
  const uid = useId();

  // Typing goes on while the slides are looked through.
  const asked = useDeferredValue(query);
  const grouped = asked.trim() === "";
  const found = useMemo(() => findSlides(decks, asked), [decks, asked]);
  const rows = useMemo(() => rowsOf(found, grouped), [found, grouped]);
  const uses = useMemo(() => usesOf([{ title: "this deck", deck: open }, ...decks.map(({ info, deck }) => ({ title: info.title, deck }))]), [decks, open]);
  const at = Math.max(
    found.findIndex((slide) => slide.key === active),
    0,
  );
  const current = found[at];
  const last = rows[rows.length - 1];
  const visible = rows.filter((row) => nearWindow(viewport, row.top, row.height, AHEAD));
  const optionId = (index: number): string => `${uid}-${index}`;

  const usesLine = (slide: FoundSlide): string => {
    const titles = usedIn(uses, slide);
    return titles.length > 0 ? `used in: ${titles.join(", ")}` : "";
  };

  const go = (index: number): void => {
    const next = found[index];
    if (!next) return;
    setActive(next.key);
    const row = rows.find((one) => "slides" in one && index >= one.first && index < one.first + one.slides.length);
    const box = scroller.current;
    if (!row || !box) return;
    if (row.top < box.scrollTop) box.scrollTop = index < 2 ? 0 : row.top;
    else if (box.clientHeight > 0 && row.top + row.height > box.scrollTop + box.clientHeight) box.scrollTop = row.top + row.height - box.clientHeight;
  };

  const toggle = useCallback((slide: FoundSlide): void => {
    setPicks((now) => {
      const next = new Map(now);
      if (!next.delete(slide.key)) next.set(slide.key, slide);
      return next;
    });
  }, []);

  /** Picks every slide from one to the other. */
  const pickRange = (from: number, to: number): void => setPicks((now) => new Map([...now, ...found.slice(Math.min(from, to), Math.max(from, to) + 1).map((slide) => [slide.key, slide] as const)]));

  const press = (slide: FoundSlide, event: MouseEvent): void => {
    list.current?.focus({ preventScroll: true });
    if (event.shiftKey) pickRange(at, found.indexOf(slide));
    else toggle(slide);
    setActive(slide.key);
  };
  // The cards keep the same handler, so a pick draws again only the card it changes.
  const latest = useRef(press);
  latest.current = press;
  const onPress = useCallback((slide: FoundSlide, event: MouseEvent) => latest.current(slide, event), []);

  const add = (): void => {
    const chosen = picks.size > 0 ? [...picks.values()] : current ? [current] : [];
    const ids = takeSlides(session, chosen, look);
    if (ids.length === 0) return;
    setPicks(new Map());
    setLarge(false);
    setAdded({ slides: ids.length, revision: session.state.revision });
  };
  // Undo is offered for as long as the slides are the last thing that happened to the deck.
  const canUndo = added !== null && added.revision === revision;
  const undo = (): void => {
    if (canUndo) session.undo();
    setAdded(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const inSearch = event.target === search.current;
    const chord = event.ctrlKey || event.metaKey;
    if (event.key === "Escape") {
      // One step at a time: the large picture, the words, what is picked, then the drawer itself.
      if (large) setLarge(false);
      else if (inSearch && query !== "") setQuery("");
      else if (picks.size > 0) setPicks(new Map());
      else return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!inSearch && event.target !== list.current) return;
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") add();
    else if (inSearch) {
      if (event.key !== "ArrowDown" || !current) return;
      list.current?.focus({ preventScroll: true });
      go(at);
    } else if (chord && !event.shiftKey && event.key.toLowerCase() === "z" && canUndo) undo();
    else if (event.key === " " && !chord) setLarge((now) => !now);
    else if ((event.key === " " && chord) || (event.key.toLowerCase() === "x" && !chord)) {
      if (current) toggle(current);
    } else if (event.key === "Home") go(0);
    else if (event.key === "End") go(found.length - 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") {
      const to = step(rows, at, event.key);
      if (event.shiftKey) pickRange(at, to);
      if (event.key === "ArrowUp" && to === at && !event.shiftKey) search.current?.focus();
      else go(to);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const none = state !== "loading" && decks.length === 0;
  return (
    <Dialog
      title="Slides from another deck"
      side
      clear
      width={WIDTH}
      onClose={onClose}
      footer={
        <TextButton primary disabled={!current && picks.size === 0} onClick={add}>
          {picks.size > 0 ? `Add ${count(picks.size)}` : "Add slide"}
        </TextButton>
      }
    >
      <div className="ks-rs" onKeyDown={onKeyDown}>
        <div className="ks-rs-search">
          <Icon name="search" size={14} />
          <input
            ref={search}
            type="search"
            className="ks-input"
            data-autofocus=""
            aria-label="Search the slides of all decks"
            placeholder="Search all decks"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive("");
              if (scroller.current) scroller.current.scrollTop = 0;
            }}
          />
        </div>
        <div className="ks-rs-scroll" ref={scroller}>
          {state === "failed" ? (
            <div className="ks-rs-note" role="alert">
              <p>Your decks could not be listed.</p>
              <TextButton onClick={retry}>Try again</TextButton>
            </div>
          ) : none ? (
            <div className="ks-rs-note">
              <p>There are no other decks yet.</p>
              <TextButton onClick={onClose}>Close</TextButton>
            </div>
          ) : state === "ready" && found.length === 0 ? (
            <div className="ks-rs-note">
              <p>No slides match.</p>
              {grouped ? null : (
                <TextButton
                  onClick={() => {
                    setQuery("");
                    search.current?.focus();
                  }}
                >
                  Clear search
                </TextButton>
              )}
            </div>
          ) : null}
          {state === "loading" && found.length === 0 ? <p className="ks-rs-note ks-rs-later">Reading your decks…</p> : null}
          {found.length > 0 && last ? (
            <div
              ref={list}
              className="ks-rs-list"
              role="listbox"
              aria-label="Slides"
              aria-multiselectable="true"
              aria-activedescendant={optionId(at)}
              tabIndex={0}
              style={{ height: last.top + last.height }}
            >
              {visible.map((row) =>
                "head" in row ? (
                  <div key={`head-${row.top}`} role="presentation" className="ks-rs-head" style={{ top: row.top }}>
                    {row.head}
                  </div>
                ) : (
                  <div key={row.slides[0]!.key} role="presentation" className="ks-rs-row" style={{ top: row.top }}>
                    {row.slides.map((slide, i) => (
                      <SlideCard
                        key={slide.key}
                        id={optionId(row.first + i)}
                        found={slide}
                        caption={grouped ? slide.title : slide.deck.info.title}
                        usedIn={usesLine(slide)}
                        picked={picks.has(slide.key)}
                        active={row.first + i === at}
                        imageUrl={imageUrl}
                        onPress={onPress}
                      />
                    ))}
                  </div>
                ),
              )}
            </div>
          ) : null}
        </div>
        <Segmented<Look> label="How it looks here" value={look} options={LOOKS} onPick={setLook} />
        <div className="ks-rs-status">
          <span role="status">{added && canUndo ? `Added ${count(added.slides)}.` : state === "loading" || found.length === 0 ? "" : count(found.length)}</span>
          {canUndo ? <TextButton onClick={undo}>Undo</TextButton> : null}
        </div>
        {large && current ? (
          <div className="ks-rs-large" role="img" aria-label={`${current.title}, larger`} onClick={() => setLarge(false)}>
            <Picture key={current.key} found={current} room={roomBeside()} imageUrl={imageUrl} />
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** The room a larger picture has beside the drawer. */
const roomBeside = (): { w: number; h: number } => ({ w: Math.max(240, Math.min(window.innerWidth - WIDTH - 72, 1100)), h: Math.max(160, window.innerHeight - 96) });
