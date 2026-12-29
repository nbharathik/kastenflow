import { type JSX, useEffect, useMemo, useRef, useState } from "react";

import type { DialogProps } from "../dialogs/types.ts";
import { useImageUrl, useThumbDeck } from "../filmstrip/SlideThumb.tsx";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Segmented } from "../ui/Fields.tsx";
import { useEditorValue } from "../useEditor.ts";
import { fixPlaces } from "./fix.ts";
import { MatchTree } from "./MatchTree.tsx";
import { KINDS, type Place, type Ticks, placesOf, rowsOf, tickedIn, toggled } from "./rows.ts";
import { useScan } from "./useScan.ts";
import "./match.css";

/** How long looking may take before anything says so, in milliseconds. */
const PATIENCE_MS = 200;

/** Goes to the slide of these places and selects what they are on, inside a group when all of it is in the same one. */
function show(session: DialogProps["session"], places: readonly Place[]): void {
  const first = places[0];
  if (!first) return;
  session.goTo(first.slide);
  session.leaveGroups();
  const paths = places.map((place) => JSON.stringify(place.find.within));
  const same = paths.every((path) => path === paths[0]);
  if (same) for (const group of first.find.within) session.enterGroup(group);
  session.select(places.flatMap(({ find }) => (find.element === null ? [] : [same ? find.element : (find.within[0] ?? find.element)])));
}

/**
 * Every font, size and colour that is not the deck's own, each with what it becomes and where it is. Nothing changes until Fix all, which
 * changes what is ticked as one step of undo. It stands at the side, so Show can show the slide while the list stays.
 */
export function MatchDialog({ session, onClose }: DialogProps): JSX.Element {
  const deck = useEditorValue(session, (state) => state.deck);
  const revision = useEditorValue(session, (state) => state.revision);
  // The slides picked in the filmstrip when the list was opened: Show picks others, and the list stays about these.
  const [picked] = useState<ReadonlySet<string> | null>(() => (session.state.slideSelection.length > 1 ? new Set(session.state.slideSelection) : null));
  const [whole, setWhole] = useState(picked === null);
  const scanned = useScan(deck, whole ? null : picked);
  const [ticks, setTicks] = useState<Ticks>(new Map());
  const [done, setDone] = useState<{ count: number; revision: number } | null>(null);
  const [slow, setSlow] = useState(false);
  const undo = useRef<HTMLButtonElement>(null);
  const thumbDeck = useThumbDeck(deck);
  const imageUrl = useImageUrl(session);
  // Thumbnails are drawn in the look of `thumbDeck`, with the slides as they are now.
  const drawn = useMemo(() => (thumbDeck === deck ? deck : { ...thumbDeck, slides: deck.slides }), [thumbDeck, deck]);
  const rows = useMemo(() => (scanned ? rowsOf(scanned.slides, scanned.found) : []), [scanned]);
  const ticked = useMemo(() => tickedIn(ticks, rows.flatMap((row) => row.places)), [ticks, rows]);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, []);
  // The button that was pressed may have nothing left to do: the way back is where the keys go.
  useEffect(() => {
    if (done) undo.current?.focus();
  }, [done]);

  const ready = scanned?.deck === deck;
  const fix = (): void => {
    // The list must be about the deck as it is.
    if (!ready || !fixPlaces(session, ticked)) return;
    setDone({ count: ticked.length, revision: session.state.revision });
  };

  return (
    <Dialog
      title="Make the deck match"
      width={440}
      side
      clear
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Close</TextButton>
          {rows.length > 0 ? (
            <TextButton primary disabled={!ready || ticked.length === 0} onClick={fix}>
              Fix all ({ticked.length})
            </TextButton>
          ) : null}
        </>
      }
    >
      <div className="ks-match">
        {picked ? (
          <Segmented
            label="Slides"
            value={whole ? "deck" : "picked"}
            options={[
              { value: "picked", label: `${picked.size} picked slides`, title: "Only the picked slides" },
              { value: "deck", label: "Whole deck", title: "Every slide" },
            ]}
            onPick={(value) => setWhole(value === "deck")}
          />
        ) : null}
        {done?.revision === revision ? (
          <p className="ks-match-done" role="status">
            {placesOf(done.count)} changed.
            <button
              ref={undo}
              type="button"
              className="ks-btn ks-text-btn"
              onClick={() => {
                session.undo();
                setDone(null);
              }}
            >
              Undo
            </button>
          </p>
        ) : null}
        {scanned === null ? (
          slow ? (
            <p className="ks-match-note" role="status">
              Looking through the slides…
            </p>
          ) : null
        ) : rows.length === 0 ? (
          <p className="ks-match-note" role="status">
            Everything matches.
          </p>
        ) : (
          KINDS.map(({ kind, title }) => {
            const mine = rows.filter((row) => row.kind === kind);
            return mine.length > 0 ? (
              <MatchTree key={kind} title={title} rows={mine} ticks={ticks} deck={drawn} imageUrl={imageUrl} onTick={(places) => setTicks((was) => toggled(was, places))} onShow={(places) => show(session, places)} />
            ) : null;
          })
        )}
      </div>
    </Dialog>
  );
}
