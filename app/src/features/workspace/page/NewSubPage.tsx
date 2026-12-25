// "+ New sub-page" at the foot of a page's sub-pages: the row turns into a
// title field where it stands, Enter makes the page under this one and opens
// it with the cursor in its text. Nothing is made before Enter.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { composing } from "../../pages/editor/ui/ime";
import { nowAt } from "../drafts";
import { linkOpens } from "../open-how";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { remember, untouched } from "../undo";
import { openAt } from "./jump";
import { HOLDS_PAGES, newPageHome } from "./new-page-home";

/** Whether a page can have sub-pages: a page or a project, and no template. */
export const canHoldPages = (note: Pick<NoteMeta, "kind" | "path">): boolean => HOLDS_PAGES.has(note.kind) && !note.path.startsWith("templates/");

/** A page written elsewhere may have no id: it is given one with its first sub-page, and the list finds the sub-page by it. */
async function showId(path: string): Promise<void> {
  const { client, noteChanged } = useWorkspace.getState();
  // The page is made either way; the list catches up with the next reading.
  const found = await client?.notesAt([nowAt(path)]).catch(() => null);
  if (found?.[0]) noteChanged(found[0]);
}

export function NewSubPage({ under }: { under: NoteMeta }) {
  /** What is typed so far; null while the row is a button. */
  const [title, setTitle] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  /** The field was left with a key: the button that takes its place has the focus. */
  const back = useRef(false);
  /** Whether the page is still in front, to open the new one from. */
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

  const close = (byKey: boolean) => {
    back.current = byKey;
    setTitle(null);
  };
  const make = async () => {
    const name = title?.trim();
    if (!name) return close(true);
    if (making) return;
    setMaking(true);
    // A refusal is said by the workspace, and the title stays to try again.
    const made = await useWorkspace.getState().create({ kind: "page", title: name, ...newPageHome(under) }, false);
    // Taken back only while nothing was written in it.
    if (made) remember(`Made “${titleOf(made.meta)}”`, { run: (say) => useWorkspace.getState().trash(made.meta.path, true, say), fits: () => untouched(made) });
    if (made && !under.id) await showId(under.path);
    setMaking(false);
    if (!made) return field.current?.focus();
    close(false);
    if (here.current) openAt(made.meta.path, { write: true }, linkOpens(under.path));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (composing(event.nativeEvent)) return;
    if (event.key === "Enter") void make();
    else if (event.key === "Escape" && !making) close(true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  if (title === null) {
    return (
      <button
        type="button"
        className="kasten-footer-link kasten-new-subpage"
        ref={(button) => {
          if (!button || !back.current) return;
          back.current = false;
          button.focus();
        }}
        onClick={() => setTitle("")}
      >
        <span className="kasten-footer-link-title">
          <Icon name="plus" className="size-4" /> New sub-page
        </span>
      </button>
    );
  }
  return (
    <div className="kasten-footer-link kasten-new-subpage is-typing">
      <Icon name="page" className="size-4" />
      <input
        ref={field}
        autoFocus
        aria-label="Title of the new sub-page"
        placeholder="Title, then Enter"
        value={title}
        readOnly={making}
        aria-busy={making}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => !making && !title.trim() && close(false)}
      />
    </div>
  );
}
