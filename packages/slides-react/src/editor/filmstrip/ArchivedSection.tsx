import type { Deck } from "@kasten-slides/wasm";
import { type JSX, useEffect, useId, useRef, useState } from "react";

import type { ImageUrl } from "../../render/index.ts";
import type { EditorSession } from "../session/session.ts";
import { Icon } from "../ui/Icon.tsx";
import { thumbHeight } from "./model.ts";
import { SlideThumb, type SlideThumbProps } from "./SlideThumb.tsx";
import "./archived.css";

/** How many archived slides are drawn at once, before the rest wait until they are scrolled near. */
export const EAGER = 10;

/**
 * A thumbnail that is drawn once its place comes near the window, and stays drawn: an archive of many slides draws the few in view
 * rather than all of them when it is opened. Where the page cannot tell what is in view, it is drawn at once.
 */
function LazyThumb({ eager, deck, slide, number, count, width, imageUrl }: { eager: boolean } & SlideThumbProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(eager || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const node = box.current;
    if (near || !node) return;
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "300px" },
    );
    watch.observe(node);
    return () => watch.disconnect();
  }, [near]);
  return (
    <div ref={box} className="ks-fs-archived-lazy" style={near ? undefined : { width, height: thumbHeight(deck.size, width) }}>
      {near ? <SlideThumb deck={deck} slide={slide} number={number} count={count} width={width} imageUrl={imageUrl} /> : null}
    </div>
  );
}

/**
 * "Archived (3)" at the end of the filmstrip, folded until it is opened: the slides the person put aside, dimmed, each with a way to
 * bring it back to where it stood or to the end. They are in the deck's file but in no show, export or check, and nothing here is
 * ever deleted. The section is not drawn at all while nothing is archived.
 */
export function ArchivedSection({ session, deck, thumbDeck, imageUrl, width }: { session: EditorSession; deck: Deck; thumbDeck: Deck; imageUrl: ImageUrl; width: number }): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const archive = deck.archive ?? [];
  if (archive.length === 0) return null;
  return (
    <section className="ks-fs-archive" aria-label="Archived slides">
      <button type="button" className="ks-btn ks-fs-archive-head" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((now) => !now)}>
        <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />
        <span>Archived ({archive.length})</span>
      </button>
      {open ? (
        <ul id={listId} className="ks-fs-archive-list">
          {archive.map((entry, i) => (
            <li key={entry.slide.id} className="ks-fs-archived" data-slide={entry.slide.id}>
              <div className="ks-fs-archived-thumb" aria-hidden="true">
                <LazyThumb eager={i < EAGER} deck={thumbDeck} slide={entry.slide} number={i + 1} count={archive.length} width={width} imageUrl={imageUrl} />
              </div>
              <div className="ks-fs-archived-actions">
                <button type="button" className="ks-btn ks-fs-restore" onClick={() => session.slides.restore([entry.slide.id])} title="Put the slide back where it stood">
                  <Icon name="archive-restore" size={14} />
                  <span>Restore</span>
                </button>
                <button type="button" className="ks-btn ks-fs-restore" onClick={() => session.slides.restore([entry.slide.id], true)} title="Put the slide back at the end of the deck">
                  <Icon name="arrow-down-to-line" size={14} />
                  <span>Restore at end</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
