import { type ReactNode, useRef, useState } from "react";

import type { DeckInfo } from "../../../lib/vault/types";
import { FloatingMenu } from "../../../shell/FloatingMenu";
import { IconButton } from "../../../ui/Button";
import { byKeyboard } from "../../../ui/last-input";
import { exportDeck, presentDeckAt, rehearseDeck } from "./deck-show";
import type { SlideSpot } from "./open-at";

/** Present, Rehearse and Export, or only the first two (`brief`), where a menu has the rest. `spot` is the slide to present from; without it a talk begins at the first. */
export function ShowActions({ info, spot = null, brief = false }: { info: DeckInfo; spot?: SlideSpot | null; brief?: boolean }) {
  const slot = useRef<HTMLSpanElement>(null);
  const [exporting, setExporting] = useState<false | "pointer" | "keys">(false);
  if (info.problem) return null;
  return (
    <>
      <IconButton icon="present" size="sm" label="Present" title="Present (P)" onClick={() => void presentDeckAt(info.path, spot)} />
      <IconButton icon="clock" size="sm" label="Rehearse" title="Rehearse (R)" onClick={() => void rehearseDeck(info.path)} />
      {!brief && (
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
      )}
    </>
  );
}

/** All else that can be done with a deck is in its menu, and Present and Rehearse are P and R. */
export function CardActions({ info, onMenu }: { info: DeckInfo; onMenu(path: string, at: { x: number; y: number }): void }): ReactNode {
  return (
    <IconButton
      icon="more"
      size="sm"
      label={`More for ${info.title}`}
      title="More"
      aria-haspopup="menu"
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        onMenu(info.path, { x: box.left, y: box.bottom + 4 });
      }}
    />
  );
}
