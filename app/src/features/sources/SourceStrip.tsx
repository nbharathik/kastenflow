// On a highlight card, under its title: which PDF or page its quote came
// from, and the way back to the spot: the button opens the PDF or the page
// there and shows the highlight. It reads the card's frontmatter, so it works
// wherever the card has moved.

import { useEffect } from "react";

import { showTextHighlight } from "../annotations/highlight-spot";
import { howFrom, useWorkspace } from "../workspace/store";
import { noteAt, treeOf } from "../workspace/tree";
import { showSpot, type Spot } from "./highlight-request";
import type { PageSource } from "./source-of";
import { useSources, useSourceTitle } from "./store";
import { Icon } from "../../ui/Icon";

export function SourceStrip({ spot }: { spot: Spot | PageSource }) {
  return "file" in spot ? <PageStrip from={spot} /> : <PdfStrip spot={spot} />;
}

/** A page is found by its id, so also under another name; by its path when it had none. */
function PageStrip({ from }: { from: PageSource }) {
  const page = useWorkspace((s) => (from.note ? treeOf(s.notes).byId.get(from.note) : undefined) ?? noteAt(s.notes, from.file));
  return (
    <div className="kasten-source-strip">
      <Icon name="page" className="size-4 text-muted" />
      {page ? (
        <>
          <span className="kasten-source-strip-from">
            From <strong>{page.title}</strong>
          </span>
          <button type="button" onClick={(e) => showTextHighlight(page.path, from.highlight, howFrom(e))}>
            Open at the highlight
          </button>
        </>
      ) : (
        <span className="kasten-source-strip-from">From a page that is not in the vault any more</span>
      )}
    </div>
  );
}

function PdfStrip({ spot }: { spot: Spot }) {
  const title = useSourceTitle(spot.source);
  useEffect(() => {
    if (!useSources.getState().list) void useSources.getState().loadList();
  }, []);
  return (
    <div className="kasten-source-strip">
      <Icon name="book" className="size-4 text-muted" />
      <span className="kasten-source-strip-from">
        From <strong>{title}</strong>
        {spot.page ? `, page ${spot.page}` : ""}
      </span>
      <button type="button" onClick={(e) => showSpot(spot, howFrom(e))}>
        Open at the highlight
      </button>
    </div>
  );
}
