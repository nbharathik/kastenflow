import { type ReactNode, useRef, useState } from "react";

import type { DeckInfo } from "../../../lib/vault/types";
import { FloatingMenu } from "../../../shell/FloatingMenu";
import { IconButton } from "../../../ui/Button";
import { byKeyboard } from "../../../ui/last-input";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { openDeckNotes } from "../deck-notes";
import { exportDeck, presentDeckAt, rehearseDeck } from "./deck-show";
import type { SlideSpot } from "./open-at";

const openNotes = ({ path, title }: DeckInfo) =>
  void openDeckNotes(path, title).catch((error: unknown) => useWorkspace.getState().toast(error instanceof Error ? error.message : String(error), "failed"));

/** Present, Rehearse and Export. `spot` is the slide to present from; without it a talk begins at the first. */
export function ShowActions({ info, spot = null }: { info: DeckInfo; spot?: SlideSpot | null }) {
  const slot = useRef<HTMLSpanElement>(null);
  const [exporting, setExporting] = useState<false | "pointer" | "keys">(false);
  if (info.problem) return null;
  return (
    <>
      <IconButton icon="present" size="sm" label="Present" title="Present (P)" onClick={() => void presentDeckAt(info.path, spot)} />
      <IconButton icon="clock" size="sm" label="Rehearse" title="Rehearse (R)" onClick={() => void rehearseDeck(info.path)} />
      <span ref={slot} className="inline-flex">
        <IconButton icon="download" size="sm" label="Export" aria-haspopup="menu" aria-expanded={exporting !== false} onClick={() => setExporting(exporting ? false : byKeyboard() ? "keys" : "pointer")} />
        {exporting && (
          <FloatingMenu
            label={`Export ${info.title}`}
            items={[
              { label: "As PDF", onSelect: () => void exportDeck(info, "pdf") },
              { label: "As PowerPoint", onSelect: () => void exportDeck(info, "pptx") },
            ]}
            at="right"
            anchor={slot}
            firstFocused={exporting === "keys"}
            onClose={() => setExporting(false)}
          />
        )}
      </span>
    </>
  );
}

export function CardActions({ info, starred, notes, onMenu }: { info: DeckInfo; starred: boolean; notes: boolean; onMenu(path: string, at: { x: number; y: number }): void }): ReactNode {
  return (
    <>
      <ShowActions info={info} />
      <IconButton icon="notebook" size="sm" label={notes ? "Deck notes" : "Start deck notes"} onClick={() => openNotes(info)} />
      <IconButton
        icon="star"
        size="sm"
        label={starred ? "Remove from Favourites" : "Add to Favourites"}
        iconClass={starred ? "size-[15px] fill-current text-favourite" : undefined}
        onClick={() => usePrefs.getState().toggleFavourite(info.path)}
      />
      <IconButton
        icon="more"
        size="sm"
        label={`More for ${info.title}`}
        aria-haspopup="menu"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          onMenu(info.path, { x: box.left, y: box.bottom + 4 });
        }}
      />
    </>
  );
}
