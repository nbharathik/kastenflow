import { useMemo, useState } from "react";

import type { NoteMeta } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { SearchField } from "../../ui/SearchField";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { useListField, useListKeys } from "../../ui/useListKeys";
import { titleOf } from "../workspace/names";
import { canHoldPages } from "../workspace/page/new-page-home";
import { useWorkspace } from "../workspace/store";
import { isPage } from "./page-picker";

/** How many pages are listed at once; typing narrows them. */
const MOST = 40;

/** A list to choose the page a deck is made from: the pages edited last first, found by the words of their name. */
export function NotePicker({ onPick }: { onPick(note: NoteMeta): void }) {
  const notes = useWorkspace((s) => s.notes);
  const [query, setQuery] = useState("");
  const pages = useMemo(() => notes.filter((note) => isPage(note) && (canHoldPages(note) || note.kind === "card")).sort((a, b) => b.modified - a.modified), [notes]);
  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return pages.filter((note) => words.every((word) => titleOf(note).toLowerCase().includes(word))).slice(0, MOST);
  }, [pages, query]);
  const rows = useMemo(() => found.map((note) => note.path), [found]);
  const keys = useListKeys({
    rows,
    onOpen: (path) => {
      const note = found.find((each) => each.path === path);
      if (note) onPick(note);
    },
  });
  const field = useListField(keys);
  return (
    <>
      <SearchField value={query} onChange={setQuery} placeholder="Find a page" className="mb-2" input={{ ...field, autoFocus: true }} />
      {found.length === 0 ? (
        <p className="py-4 text-13 text-muted">{pages.length === 0 ? "No pages yet" : "No page is called that"}</p>
      ) : (
        <RowList label="Pages" keys={keys} as="listbox" size="nav" still>
          {found.map((note) => (
            <Row key={note.path} id={note.path} title={titleOf(note)} mark={<Icon name={note.kind === "project" ? "project" : "page"} className="size-4 text-muted" />} />
          ))}
        </RowList>
      )}
    </>
  );
}
