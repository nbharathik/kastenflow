// A project's pages on its home: rows that open, and can be picked to do
// something with several at once, as in every list of pages.

import { memo, useMemo } from "react";

import { relativeTime } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import { showOpenMenu } from "../../shell/open-menu";
import { selectEntry } from "../../shell/select-entry";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { RowMore } from "../../ui/RowMore";
import { useListKeys, useListState } from "../../ui/useListKeys";
import { PagesBar } from "../pick/PagesBar";
import { usePageActions } from "../pick/use-page-actions";
import { iconOf, titleOf } from "../workspace/names";
import { howFrom, useWorkspace } from "../workspace/store";

/** A page of the project, and how many it holds. */
export interface TopPage {
  note: NoteMeta;
  children: number;
}

const PageLine = memo(function PageLine({ note, inside }: { note: NoteMeta; inside: number }) {
  const fact = inside > 0 ? `${inside} sub-page${inside === 1 ? "" : "s"}` : relativeTime(note.modified);
  const title = titleOf(note);
  return <Row id={note.path} title={title} mark={<IconOrEmoji icon={iconOf(note)} />} facts={fact} actions={<RowMore id={note.path} title={title} />} />;
});

export function PagesToPick({ pages }: { pages: readonly TopPage[] }) {
  const rows = useMemo(() => pages.map(({ note }) => note.path), [pages]);
  const asked = usePageActions();
  const keys = useListKeys({
    rows,
    pickable: true,
    onOpen: (path, event) => useWorkspace.getState().openPath(path, howFrom(event)),
    onMenu: (path, { x, y }) => showOpenMenu({ clientX: x, clientY: y, preventDefault: () => {} }, path, [selectEntry(keys, path)]),
    actions: asked.actions,
    textOf: (path) => {
      const page = pages.find(({ note }) => note.path === path);
      return page ? titleOf(page.note) : "";
    },
  });
  const picked = useListState(keys, (s) => s.picked);
  const chosen = useMemo(() => pages.map(({ note }) => note).filter((note) => picked.has(note.path)), [pages, picked]);
  return (
    <>
      <RowList label="Pages of this project" keys={keys} size="nav">
        {pages.map(({ note, children }) => (
          <PageLine key={note.path} note={note} inside={children} />
        ))}
      </RowList>
      <PagesBar keys={keys} rows={chosen} total={pages.length} onPickAll={keys.pickAll} onClear={keys.clear} noun="page" asked={asked} />
    </>
  );
}
