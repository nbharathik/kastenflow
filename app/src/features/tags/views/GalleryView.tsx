// A tag's notes as a gallery: a tile each with its cover (or a tint of its
// own), icon, title, first lines and the values of its first properties.
// A plain click peeks, as in the other views; "+ New" adds a note.

import "../../dashboard/dashboard.css";

import { useContext, useRef } from "react";

import { useFlip } from "../../../lib/flip";
import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { NoteTile } from "../../dashboard/NoteTiles";
import { usePlaceState } from "../../workspace/place-state";
import { addNote } from "../actions";
import { useNoteHome } from "../home";
import { ParentChip, useParentTitle } from "../sub-items";
import { MadeContext } from "../use-membership";
import type { ViewProps } from "./types";
import { rowDefs, Values } from "./ListView";
import { fillOf } from "./table/prefill";

/** Tiles drawn at first, and added per "Show more". */
const PAGE = 60;

/** A tile; a sub-item of another note of the database says so with a chip. */
function Tile({ note, defs }: { note: NoteMeta; defs: PropDef[] }) {
  const parent = useParentTitle(note);
  return (
    <NoteTile
      note={note}
      peek
      detail={
        defs.length || parent ? (
          <>
            <ParentChip note={note} />
            {defs.length ? <Values note={note} defs={defs} /> : null}
          </>
        ) : undefined
      }
    />
  );
}

export function GalleryView({ tag, schema, view, notes, project = null, add: make }: ViewProps) {
  const home = useNoteHome();
  const made = useContext(MadeContext);
  const add = async () => {
    const values = fillOf(view, schema);
    const note = make ? await make("Untitled", values) : (await addNote(tag, "Untitled", values, { project: project ?? home.project, parent: home.parent }))?.meta;
    if (note) made(note.path);
  };
  const defs = rowDefs(schema);
  const [limit, setLimit] = usePlaceState("gallery limit", PAGE);
  const more = notes.length - limit;
  const tiles = useRef<HTMLDivElement>(null);
  useFlip(tiles, notes);
  return (
    <div className="kasten-tag-gallery">
      <div ref={tiles} className="kasten-tiles is-four" aria-label="Notes">
        {notes.slice(0, limit).map((note) => (
          <Tile key={note.path} note={note} defs={defs} />
        ))}
        <button type="button" data-flip="+" className="kasten-tile is-new" onClick={() => void add()}>
          <span className="kasten-tile-body">+ New</span>
        </button>
      </div>
      {more > 0 && (
        <button type="button" className="kasten-dash-more" onClick={() => setLimit((l) => l + PAGE)}>
          Show {Math.min(more, PAGE)} more
        </button>
      )}
    </div>
  );
}
