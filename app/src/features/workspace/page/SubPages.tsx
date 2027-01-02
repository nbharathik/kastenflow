// The pages inside a page that its text does not name, right under the text:
// those it names are in it already. A project that shows its home has them there.

import { useEffect, useMemo, useState, type MouseEvent } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { openMenuHandlers } from "../../../shell/open-menu";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { linksOut } from "../../panel/links/links-out";
import { projectHome } from "../../projects/home";
import { iconOf, titleOf } from "../names";
import { howFromPage } from "../open-how";
import { isArchived } from "../project-order";
import { useWorkspace } from "../store";
import { childrenOf, pagesIn } from "../tree";
import { SubPageLinks } from "./SubPageLinks";
import type { BodyStore } from "./use-page-editor";

/** As many as are shown at first: a page can hold hundreds. */
const FIRST = 15;

/** The pages inside `note` that are listed on its page. */
function listedIn(notes: readonly NoteMeta[], note: NoteMeta): NoteMeta[] {
  const inside = note.kind === "project" && !projectHome(note.props).shown ? pagesIn(notes, note) : childrenOf(notes, note);
  const apart = (n: NoteMeta) => n.kind === "project" && isArchived(n);
  return inside.some(apart) ? inside.filter((n) => !apart(n)) : inside;
}

export function SubPages({ note, body }: { note: NoteMeta; body?: BodyStore }) {
  // It reads the list itself, so that a save elsewhere draws these rows and not the whole page around them.
  const notes = useWorkspace((s) => s.notes);
  const pages = useUnnamed(listedIn(notes, note), note, notes, body);
  const [all, setAll] = useState(false);
  if (pages.length === 0) return null;
  const shown = all || pages.length <= FIRST + 1 ? pages : pages.slice(0, FIRST);
  return (
    <section className="kasten-sub-pages" aria-label="Sub-pages">
      <SubPageLinks pages={shown}>{(page) => <SubPage note={page} from={note.path} />}</SubPageLinks>
      {shown.length < pages.length && (
        <button type="button" className="kasten-sub-pages-more" onClick={() => setAll(true)}>
          Show all {pages.length}
        </button>
      )}
    </section>
  );
}

/** The text is looked at again this long after the last key. */
const SETTLE_MS = 500;

/** The sub-pages that the page's own text does not link to. */
function useUnnamed(children: NoteMeta[], note: NoteMeta, notes: readonly NoteMeta[], body?: BodyStore): NoteMeta[] {
  const [text, setText] = useState(() => body?.get() ?? "");
  const any = children.length > 0;
  useEffect(() => {
    if (!body || !any) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setText(body.get());
    const stop = body.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => setText(body.get()), SETTLE_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [body, any]);
  const named = useMemo(() => new Set(any ? linksOut(text, notes, note).flatMap((l) => (l.kind === "page" ? [l.note.path] : [])) : []), [any, text, notes, note]);
  return children.filter((child) => !named.has(child.path));
}

/** A sub-page: a plain click follows the page's `opens` key or Settings, a
 * click with a key what the key says; right-click shows the Open menu and the
 * middle button opens a tab. */
function SubPage({ note, from }: { note: NoteMeta; from: string }) {
  const openPath = useWorkspace((s) => s.openPath);
  return (
    <button type="button" onClick={(e: MouseEvent) => openPath(note.path, howFromPage(e, from, note.path))} {...openMenuHandlers(note.path)}>
      <IconOrEmoji icon={iconOf(note)} /> {titleOf(note)}
    </button>
  );
}
