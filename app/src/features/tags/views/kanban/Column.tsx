// One column of the board: the option it stands for with its mark and count,
// its cards in the view's order, and "New" under them. An empty column stays
// as a place to put cards. A value the schema does not list (a card written
// elsewhere) gets a column too, which cards can leave but not join, since the
// core writes only the select's options.

import { memo, useCallback, useLayoutEffect, useRef } from "react";

import { useFlip } from "../../../../lib/flip";
import type { NoteMeta, PropDef, TagSchema } from "../../../../lib/vault/types";
import { Menu, type MenuEntry } from "../../../../shell/Menu";
import { IconButton } from "../../../../ui/Button";
import { Icon } from "../../../../ui/Icon";
import { StatusMark } from "../../../../ui/StatusMark";
import { optionSwatch } from "../../../panel/properties/schemas";
import { titleOf } from "../../../workspace/names";
import { valueOf, type Column } from "../../model";
import { markOf } from "../list/groups";
import { NewLine } from "../list/NewLine";
import type { Typing } from "../list/use-typing";
import { Card, type CardLook } from "./Card";
import { useBoard } from "./context";
import { estimate } from "./heights";
import type { ColumnFoot } from "../types";
import { columnKey, takesCards } from "./model";
import { useColumnWindow } from "./use-column-window";

interface ColumnProps {
  /** With the cards shown, which may be the first of more. */
  column: Column;
  /** How many cards it has. */
  total: number;
  /** The select the board groups by. */
  def: PropDef;
  schema: TagSchema | null;
  look: CardLook;
  /** The field for new pages, for the column it is open in; null for the others. */
  typing: Typing;
  menu: MenuEntry[];
  onNew(column: string): void;
  /** More under its cards that is not a page. */
  foot?: ColumnFoot;
}

/** Letters of a title in one line of a card, about. */
const LINE = 32;
const some = (value: unknown) => value !== null && value !== undefined && value !== "" && value !== false && !(Array.isArray(value) && value.length === 0);

function Mark({ value, def, schema }: { value: string | null; def: PropDef; schema: TagSchema | null }) {
  const status = markOf({ key: def.key, kind: "select", options: def.options }, value, schema);
  if (status) return <StatusMark status={status} label="" />;
  return <span aria-hidden="true" className="kasten-group-dot" style={value === null ? undefined : { background: optionSwatch(value, def.options).fg }} />;
}

export const BoardColumn = memo(function BoardColumn({ column: { value, label, notes }, total, def, schema, look, typing, menu, onNew, foot }: ColumnProps) {
  const { keys, press, redrawn, still } = useBoard();
  const list = useRef<HTMLDivElement>(null);
  const key = columnKey(value);
  const guess = useCallback(
    (note: NoteMeta) =>
      estimate({
        lines: Math.min(3, Math.ceil(titleOf(note).length / LINE) || 1),
        values: look.defs.filter(({ key }) => some(valueOf(note, key))).length,
        preview: (look.preview === "cover" && !note.cover) || (look.preview === "text" && !note.excerpt) ? "none" : look.preview,
      }),
    [look],
  );
  const { range, above, below } = useColumnWindow(list, notes, guess, keys);
  // Cards glide to their place when one is added, moved or taken away; one let go by hand is in its place already.
  useFlip(list, notes, still());
  // Cards new on the page make way for one that is carried.
  useLayoutEffect(() => {
    redrawn(key);
  });
  const takes = takesCards(value, def);
  const count = total + (foot?.count ?? 0);
  return (
    <div
      role="rowgroup"
      aria-label={label}
      className="kasten-kanban-col"
      data-column={key}
      data-refuses={takes ? undefined : ""}
      onPointerDown={press}
      // Keeps the middle button from starting to scroll, so that it can open a tab.
      onMouseDown={(event) => event.button === 1 && event.preventDefault()}
    >
      <div role="row" className="kasten-kanban-head ui-stays" title={takes ? undefined : `“${label}” is not one of the options of ${def.key}: cards can leave this column but not join it`}>
        <span role="rowheader" className="kasten-kanban-heading">
          <Mark value={value} def={def} schema={schema} />
          <span className="kasten-kanban-label">{label}</span>
          <span className="kasten-kanban-count" aria-label={`${count} ${count === 1 ? "card" : "cards"}`}>
            {count.toLocaleString()}
          </span>
        </span>
        <span role="gridcell" className="kasten-kanban-tools">
          <Menu label={`More for ${label}`} items={menu} buttonClass="ui-icon-btn is-sm">
            <Icon name="more" className="size-[15px]" />
          </Menu>
          {takes && <IconButton icon="plus" size="sm" label={`New page in ${label}`} title="New page" onClick={() => onNew(key)} />}
        </span>
      </div>
      <div ref={list} role="presentation" className="kasten-kanban-cards" data-cards data-keep-scroll={`column ${key}`}>
        {above > 0 && <div aria-hidden="true" style={{ height: above }} />}
        {notes.slice(range.from, range.to).map((note) => (
          <Card key={note.path} note={note} look={look} />
        ))}
        {below > 0 && <div aria-hidden="true" style={{ height: below }} />}
        {foot && foot.count > 0 && (
          <div role="row" className="kasten-kanban-lines">
            <div role="gridcell">{foot.node}</div>
          </div>
        )}
        {takes && (
          <div className="kasten-kanban-foot" data-foot="" role="presentation">
            <NewLine head={key} group={label} typing={typing} keys={keys} />
          </div>
        )}
      </div>
    </div>
  );
});
