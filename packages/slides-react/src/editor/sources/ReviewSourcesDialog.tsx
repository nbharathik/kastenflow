import { type Deck, type Slide } from "@kasten-slides/wasm";
import { type JSX, useEffect, useMemo, useRef, useState } from "react";

import type { ImageUrl } from "../../render/index.ts";
import type { DialogProps } from "../dialogs/types.ts";
import { SlideThumb, useImageUrl, useThumbDeck } from "../filmstrip/SlideThumb.tsx";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useEditorValue } from "../useEditor.ts";
import { type ReviewRow, applyReview, offered, reviewSources, reviewedText, saysTheSame, staysWhenLeft } from "./review.ts";
import "./review.css";

const THUMB = 168;

/** What stands beside a row, by whether it is taken. */
function stateWords(row: ReviewRow, now: Slide | null, taken: boolean): string {
  switch (row.state) {
    case "update":
      if (saysTheSame(row, now)) return "The page changed, but what this slide shows stays the same.";
      if (row.unsure) return "The page changed. Whether you changed the slide cannot be told, so an update may replace words you wrote.";
      return taken ? "The page changed." : "The page changed. The slide stays as it is for now.";
    case "edited":
      return taken ? "You changed this slide too. The page’s words will replace yours." : "You changed this slide too. It stays as you have it.";
    case "new":
      return taken ? "The page has a new section." : "The page has a new section. No slide is added.";
    case "gone":
      return taken ? "Its section is no longer in the page. The slide will be taken out." : "Its section is no longer in the page. The slide stays.";
    case "missing":
      return row.reason ?? "The page is not there any more.";
  }
}

/** What a row is called: its slide, or where a new one goes. */
function rowName(row: ReviewRow): string {
  if (row.state !== "new") return `Slide ${row.number}: ${row.title}`;
  return row.number > 0 ? `New after slide ${row.number}: ${row.title}` : `New at the start: ${row.title}`;
}

const TICK = { update: "Update slide", edited: "Update slide", gone: "Take out slide", new: "Add slide", missing: "" } as const;
const tickName = (row: ReviewRow): string => (row.state === "new" ? `Add “${row.title}”` : `${TICK[row.state]} ${row.number}`);

function mainWords(rows: readonly ReviewRow[], taken: ReadonlySet<string>): string {
  const picked = rows.filter((row) => taken.has(row.key));
  if (picked.length === 0) return rows.some(staysWhenLeft) ? "Keep mine" : "Update slides";
  const all = (state: ReviewRow["state"]): boolean => picked.every((row) => row.state === state);
  const verb = all("new") ? "Add" : all("gone") ? "Take out" : "Update";
  return picked.length === 1 ? `${verb} 1 slide` : `${verb} ${picked.length} slides`;
}

interface PictureProps {
  label: string;
  deck: Deck;
  slide: Slide | null;
  number: number;
  count: number;
  none: string;
  imageUrl: ImageUrl;
}

/** The slide before or after, drawn small; words where there is none. */
function Picture({ label, deck, slide, number, count, none, imageUrl }: PictureProps): JSX.Element {
  return (
    <figure className="ks-rv-picture">
      <div className="ks-rv-frame" style={{ width: THUMB, height: Math.round((THUMB * deck.size.h) / deck.size.w) }}>
        {slide ? <SlideThumb deck={deck} slide={slide} number={number} count={count} width={THUMB} imageUrl={imageUrl} /> : <span>{none}</span>}
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

/**
 * The slides made from pages, after the pages changed: each as it is and as its page would make it, with a tick to take it. What is as it was made,
 * and what is new, is ticked; a slide the person changed, and one whose section is gone, is not. One button does it, as one step of undo.
 */
export function ReviewSourcesDialog({ session, onClose }: DialogProps): JSX.Element {
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const deck = useEditorValue(session, (state) => state.deck);
  const drawnWith = useThumbDeck(deck);
  const imageUrl = useImageUrl(session);
  const slides = useMemo(() => new Map(deck.slides.map((slide) => [slide.id, slide])), [deck.slides]);
  const main = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let live = true;
    reviewSources(session).then(
      (found) => {
        if (!live) return;
        setRows(found);
        setTaken(offered(found));
      },
      () => {
        if (!live) return;
        setFailed(true);
        setRows([]);
      },
    );
    return () => {
      live = false;
    };
  }, [session]);

  // The button could not be pressed while the pages were read: now Enter does what is ticked.
  useEffect(() => {
    if (rows && rows.length > 0) main.current?.querySelector("button")?.focus();
  }, [rows]);

  const canChange = (rows ?? []).filter((row) => row.state !== "missing");
  const ready = canChange.some((row) => taken.has(row.key) || staysWhenLeft(row));

  const toggle = (key: string, on: boolean): void => {
    const next = new Set(taken);
    if (on) next.add(key);
    else next.delete(key);
    setTaken(next);
  };

  const apply = (): void => {
    if (!rows) return;
    session.host.notify?.(reviewedText(applyReview(session, rows, taken)));
    onClose();
  };

  return (
    <Dialog
      title="Review slides made from pages"
      width={760}
      onClose={onClose}
      footer={
        rows !== null && canChange.length === 0 ? (
          <TextButton primary onClick={onClose}>
            Close
          </TextButton>
        ) : (
          <>
            <TextButton onClick={onClose}>Cancel</TextButton>
            <span ref={main}>
              <TextButton primary disabled={!ready} onClick={apply}>
                {mainWords(canChange, taken)}
              </TextButton>
            </span>
          </>
        )
      }
    >
      {rows === null ? (
        <p className="ks-rv-note" role="status">
          Looking at the pages…
        </p>
      ) : null}
      {rows?.length === 0 ? <p className="ks-rv-note">{failed ? "The pages could not be compared with the slides." : "Every slide made from a page says what its page says. Nothing to review."}</p> : null}
      {rows && rows.length > 0 ? (
        <ul className="ks-rv-list" aria-label="Slides to review">
          {rows.map((row) => {
            const on = taken.has(row.key);
            const now = row.state === "new" || row.slide === null ? null : (slides.get(row.slide) ?? null);
            const page = row.pageTitle ?? row.page;
            return (
              <li key={row.key}>
                <label className={`ks-rv-row is-${row.state}${on ? " is-on" : ""}`}>
                  {row.state === "missing" ? <span /> : <input type="checkbox" aria-label={tickName(row)} checked={on} onChange={(event) => toggle(row.key, event.target.checked)} />}
                  <span className="ks-rv-what">
                    <span className="ks-rv-slide">{rowName(row)}</span>
                    <span className="ks-rv-page">{row.section && row.section !== row.title ? `${page} › ${row.section}` : page}</span>
                    <span className="ks-rv-state">{stateWords(row, now, on)}</span>
                  </span>
                  {row.state === "missing" ? null : (
                    <span className="ks-rv-pictures">
                      <Picture label="Now" deck={drawnWith} slide={now} number={row.number} count={deck.slides.length} none="No slide yet" imageUrl={imageUrl} />
                      <Icon name="arrow-right" size={16} />
                      <Picture label="From the page" deck={drawnWith} slide={row.made} number={row.number + (row.state === "new" ? 1 : 0)} count={deck.slides.length} none="No slide" imageUrl={imageUrl} />
                    </span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Dialog>
  );
}
