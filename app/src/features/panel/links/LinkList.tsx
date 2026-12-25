// The rows of the panel's links, all of one kind of row, with the list keys:
// the first few until all are asked for, and only those in view of a long list.

import { memo, useMemo, useState } from "react";

import { showOpenMenu } from "../../../shell/open-menu";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Row } from "../../../ui/Row";
import { RowList } from "../../../ui/RowList";
import { RowWindow } from "../../../ui/RowWindow";
import { useListKeys } from "../../../ui/useListKeys";
import { usePeek } from "../../peek/store";
import { dragNotes } from "../../workspace/drag";
import { iconOf } from "../../workspace/names";
import { howFrom, useWorkspace } from "../../workspace/store";
import { contextOf, pickedOut, type Filter, type LinkRow } from "./link-rows";

/** More rows than this wait behind "Show all". */
const FEW = 12;
/** From here on only the rows in view are drawn, which need one height. */
const LONG = 80;
/** A row with its line of context, as in links.css. */
const TWO_LINES = 44;

interface Props {
  rows: readonly LinkRow[];
  filter: Filter;
  /** The page's title, picked out where others name it. */
  title: string;
  busy: boolean;
  onLink(row: LinkRow): void;
}

export function LinkList({ rows, filter, title, busy, onLink }: Props) {
  const [all, setAll] = useState(false);
  const shown = useMemo(() => (all || rows.length <= FEW ? rows : rows.slice(0, FEW)), [rows, all]);
  const ids = useMemo(() => shown.map((row) => row.id), [shown]);
  const byId = useMemo(() => new Map(shown.map((row) => [row.id, row])), [shown]);
  // The page open beside, when it is one of these.
  const beside = usePeek((s) => (s.peek && byId.has(s.peek.path) ? s.peek.path : null));
  const keys = useListKeys({
    rows: ids,
    peek: beside,
    onOpen: (id, event) => {
      const row = byId.get(id);
      if (row?.path) useWorkspace.getState().openPath(row.path, howFrom(event));
      else if (row) createPage(row);
    },
    onPeek: (id) => {
      const path = id === null ? null : byId.get(id)?.path;
      if (path) useWorkspace.getState().openPath(path, "peek-side");
      else usePeek.getState().close();
    },
    onMenu: (id, at) => {
      const path = byId.get(id)?.path;
      if (path) showOpenMenu({ clientX: at.x, clientY: at.y, preventDefault() {} }, path);
    },
    textOf: (id) => byId.get(id)?.title ?? id,
  });
  const long = shown.length > LONG;
  const draw = (id: string) => <Line key={id} row={byId.get(id)!} filter={filter} title={title} busy={busy} two={long} onLink={onLink} />;
  return (
    <>
      <RowList label="Links" keys={keys} size="nav" className="kasten-links-list">
        {long ? (
          <RowWindow ids={ids} height={TWO_LINES}>
            {draw}
          </RowWindow>
        ) : (
          ids.map(draw)
        )}
      </RowList>
      {shown.length < rows.length && (
        <Button
          size="sm"
          tone="quiet"
          className="kasten-links-more"
          onClick={() => {
            setAll(true);
            // The button goes: the keys go on in the list, at the first row it brought.
            requestAnimationFrame(() => keys.goTo(rows[FEW]!.id));
          }}
        >
          Show all {rows.length.toLocaleString()}
        </Button>
      )}
    </>
  );
}

const createPage = (row: LinkRow) => void useWorkspace.getState().create({ kind: "page", title: row.title }, false);

/** This page links there, and that page links here. */
const BothWays = () => (
  <span role="img" aria-label="Links both ways" title="Links both ways">
    ↔
  </span>
);

const Line = memo(function Line({ row, filter, title, busy, two, onLink }: { row: LinkRow; filter: Filter; title: string; busy: boolean; two: boolean; onLink(row: LinkRow): void }) {
  const context = contextOf(row, filter);
  const [before, picked, after] = pickedOut(context, row.sides.has("from") && !row.sides.has("to") && !row.mention ? "" : title);
  const both = row.sides.has("to") && row.sides.has("from");
  return (
    <Row
      id={row.id}
      title={row.title}
      mark={row.line ? <Icon name={row.line} className={`size-4${row.path === null ? " text-danger" : ""}`} /> : <IconOrEmoji icon={iconOf(row.icon!)} />}
      detail={
        context || two ? (
          <span title={context}>
            {before}
            {picked && <mark>{picked}</mark>}
            {after}
          </span>
        ) : undefined
      }
      facts={both ? <BothWays /> : undefined}
      actions={
        row.path === null ? (
          <Button size="sm" tone="quiet" aria-label={`Create ${row.title}`} onClick={() => createPage(row)}>
            Create
          </Button>
        ) : row.sides.has("mentions") ? (
          <Button size="sm" tone="quiet" aria-label={`Link it in ${row.title}`} disabled={busy} onClick={() => onLink(row)}>
            Link it
          </Button>
        ) : undefined
      }
      draggable={row.page}
      onDragStart={row.page ? (event) => dragNotes(event, [row.path!]) : undefined}
    />
  );
});
