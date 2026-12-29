// The table's last row: "+ New", in line with the titles. A click, C or the
// down arrow from the last row opens a field for the title; Enter makes a page
// with the values that let the view show it, and the field stays for the next
// one. Escape, or the up arrow in an empty field, goes back to the rows. While
// it is open the row stays in sight at the foot, however long the table is.

import { useEffect, useRef, useState, type RefObject } from "react";

import type { NoteMeta } from "../../../../lib/vault/types";
import { lineIcon } from "../../../../ui/glyph";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { titleOf } from "../../../workspace/names";
import { Glyph } from "./icons";
import { Said } from "../../../../ui/Said";

const FRESH_MS = 1600;

/** The note just added here: scrolled into view once the table lists it,
 * and marked for a moment so the eye finds it. */
export function useFresh(notes: readonly NoteMeta[], reveal: (row: number) => void): [string | null, (path: string) => void] {
  const [fresh, setFresh] = useState<string | null>(null);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => setFresh(null), FRESH_MS);
    return () => clearTimeout(timer);
  }, [fresh]);
  useEffect(() => {
    if (!fresh || shown.current === fresh) return;
    const row = notes.findIndex((n) => n.path === fresh);
    if (row < 0) return;
    shown.current = fresh;
    reveal(row);
  }, [fresh, notes, reveal]);
  return [fresh, setFresh];
}

interface NewRowProps {
  /** What is typed in the field, kept while the view is away. */
  title: string;
  setTitle(title: string | ((now: string) => string)): void;
  /** The field is open because its title was half written when the view was left. */
  back: boolean;
  /** The name of what the page joins: "#tag", or what the source is called. */
  into: string;
  /** Whether that is a tag's database. */
  tagged: boolean;
  /** The field is open. */
  open: boolean;
  onOpen(): void;
  /** Closes the field; `back` gives the keys to the rows, to the page made last when there is one. */
  onClose(back: boolean, last: string | null): void;
  /** Makes the page; its path, or null when it was refused (which is told). */
  make(title: string): Promise<string | null>;
  /** The page made, so the table can show where it went. */
  onAdded(path: string): void;
  /** How many notes the view shows, for screen readers. */
  count: number;
  /** Past the last row: its place among the rows drawn. */
  pos: number;
  /** The row, where Tab past the table's last cell lands. */
  footRef: RefObject<HTMLDivElement | null>;
  /** The row a new sub-item is being made under. */
  under: NoteMeta | null;
  /** The group new pages go into, by its name. */
  group: string | null;
}

export function NewRow({ title, setTitle, back, into, tagged, open, onOpen, onClose, make, onAdded, count, pos, footRef, under, group }: NewRowProps) {
  const last = useRef<string | null>(null);
  const close = (toRows: boolean) => {
    setTitle("");
    onClose(toRows, last.current);
    last.current = null;
  };
  const create = async () => {
    const text = title.trim();
    if (!text) return close(true);
    setTitle("");
    const path = await make(text);
    if (path) {
      last.current = path;
      onAdded(path);
    }
    // The core said why (toasted); what was typed comes back to try again.
    else setTitle((typed) => typed || text);
  };
  const label = under ? `Title of a new sub-item of ${titleOf(under)}` : tagged ? `Title of a new row in ${into}` : `Title of a new page in ${into}`;
  const hint = under ? `Sub-item of “${titleOf(under)}”, then Enter` : group ? `New in “${group}”, then Enter` : "Type a title, then Enter";
  return (
    <div ref={footRef} role="row" aria-rowindex={pos + 2} className={`kasten-table-new-row${open ? " is-open" : ""}`}>
      <div role="gridcell" className="kasten-table-new-cell">
        {open ? (
          <form
            className="kasten-table-new"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <span className="kasten-table-icon" aria-hidden="true">
              <IconOrEmoji icon={lineIcon("page")} />
            </span>
            <input
              autoFocus={!back}
              aria-label={label}
              placeholder={hint}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || (e.key !== "Escape" && !(e.key === "ArrowUp" && !title))) return;
                e.preventDefault();
                e.stopPropagation();
                close(true);
              }}
              onBlur={() => !title.trim() && close(false)}
            />
          </form>
        ) : (
          <button type="button" className="kasten-table-new-button" aria-label="New row" onClick={onOpen} onKeyDown={(e) => (e.key === "ArrowUp" || e.key === "Escape") && (e.preventDefault(), e.stopPropagation(), onClose(true, null))}>
            <Glyph name="plus" />
            New
          </button>
        )}
        <Said about="results" className="kasten-table-count sr-only">
          {count.toLocaleString()} {count === 1 ? "note" : "notes"}
        </Said>
      </div>
    </div>
  );
}
