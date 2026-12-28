// One cell of the table: the title (opens the note), a built-in field
// (read-only) or a property, shown and edited by its type. A property edit
// shows at once and goes to the core; a refusal puts the old value back.

import { useContext, useRef, type ComponentType, type KeyboardEvent } from "react";

import { relativeTime } from "../../../../lib/dates";
import type { NoteMeta } from "../../../../lib/vault/types";
import { isChecked, propOf } from "../../../panel/properties/values";
import { iconOf, titleOf } from "../../../workspace/names";
import { howFromView } from "../../../workspace/store";
import { CALCULATED, CalculatedCue, ProblemChip } from "../../formula/FormulaMark";
import { formulaText } from "../../formula/rows";
import { useCellProblem } from "../../formula/use-formula-rows";
import { valueOf } from "../../model";
import { MultiCell, SelectCell } from "./cells/ChoiceCell";
import { CheckCell, DateCell } from "./cells/DateCell";
import { RelationCell } from "./cells/RelationCell";
import { TagsCell } from "./cells/TagsCell";
import { TextCell } from "./cells/TextCell";
import type { TypeCellProps } from "./cells/types";
import type { Column } from "./columns";
import { useCellHandle, usePending, type Move, type TableCtx } from "./context";
import { own, readableDate } from "./format";
import { Glyph } from "./icons";
import { RowToolsContext } from "./row-tools";
import { TitleRename } from "./TitleRename";
import type { Fold } from "./subitems";
import { dragNotes } from "../../../workspace/drag";
import { IconButton } from "../../../../ui/Button";
import { Icon } from "../../../../ui/Icon";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";

export interface CellProps {
  note: NoteMeta;
  column: Column;
  row: number;
  col: number;
  active: boolean;
  editing: boolean;
  seed: string | null;
  ctx: TableCtx;
  id: string;
  /** Sub-items: how far inside other rows this row is, its fold, and whether it only shows for a match below it. */
  depth: number;
  fold: Fold;
  dim: boolean;
  /** The row is picked. */
  selected?: boolean;
  /** It is in the range of cells picked, or about to be filled. */
  ranged?: boolean;
  filling?: boolean;
  /** It is the last cell of the range (or the active cell alone): it has the corner that fills down. */
  corner?: boolean;
}

export function Cell(props: CellProps) {
  switch (props.column.kind) {
    case "title":
      return <TitleCell {...props} />;
    case "builtin":
      return props.column.key === "tags" ? <TagsCell {...props} /> : <FieldCell {...props} />;
    default:
      return props.column.def?.type === "formula" ? <FormulaCell {...props} /> : <PropCell {...props} />;
  }
}

/** A cell's classes, from its kind and what is going on with it. */
export const cellClass = (kind: string, { active, editing = false, ranged = false, filling = false }: Pick<CellProps, "active" | "ranged" | "filling"> & { editing?: boolean }) =>
  `kasten-table-cell ${kind}${active ? " is-active" : ""}${editing ? " is-editing" : ""}${ranged ? " is-ranged" : ""}${filling ? " is-filling" : ""}`;

/** The small corner that fills the cells below when it is dragged down (useCellDrag.ts). Ctrl+D does the same. */
export const Corner = () => <span aria-hidden="true" className="kasten-table-corner" title="Drag down to fill" />;

/** The title: a click opens the page (with Ctrl in a tab, with Shift in the side
 * stack), Enter too, and Shift+Enter in full. F2 or the row's menu renames it
 * in place. The letters pressed on it are the row's (useRowKeys.ts). */
function TitleCell(props: CellProps) {
  const { note, row, col, active, editing, ctx, id, depth, fold, dim, selected = false, ranged = false } = props;
  const tree = fold !== "none";
  const tools = useContext(RowToolsContext);
  useCellHandle(
    ctx,
    active && !editing,
    (e) => {
      if (e.key === "F2" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        ctx.edit(note.path, "title");
        return true;
      }
      if (e.key !== "Enter") return false;
      // Ctrl+Shift+Enter makes a sub-item of the row.
      if (tree && e.shiftKey && (e.ctrlKey || e.metaKey)) {
        if (note.kind !== "page") return false;
        ctx.sub.current?.addUnder(note);
        return true;
      }
      // Shift+Enter on its own is the full page; with Ctrl, the usual ways to open.
      ctx.open(note.path, e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey ? "full" : howFromView(e));
      return true;
    },
    tree
      ? (e) => {
          const sub = ctx.sub.current;
          if (!sub?.enabled) return false;
          if (e.key === "ArrowRight" && fold === "closed") sub.toggle(note, true);
          else if (e.key === "ArrowLeft" && fold === "open" && !dim) sub.toggle(note, false);
          else if (e.key === "Tab" && !e.shiftKey) sub.indent(note);
          else if (e.key === "Tab" && depth > 0) sub.outdent(note);
          else return false;
          return true;
        }
      : undefined,
  );
  return (
    <div
      role="rowheader"
      id={id}
      aria-selected={active || ranged}
      className={cellClass("is-title", props)}
      style={depth > 0 ? { paddingLeft: `calc(var(--lead) + ${depth} * var(--sub-step))` } : undefined}
      draggable={(tree && !editing) || undefined}
      onDragStart={tree ? (e) => dragNotes(e, [note.path]) : undefined}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onClick={(e) => {
        // The second click of a double-click has nothing more to open.
        if (editing || e.detail > 1) return;
        ctx.activate(row, col);
        ctx.open(note.path, howFromView(e));
      }}
      onAuxClick={(e) => {
        if (e.button !== 1) return;
        ctx.activate(row, col);
        ctx.open(note.path, "tab");
      }}
    >
      {tools.ordering && (
        <span
          role="button"
          tabIndex={-1}
          draggable
          className="kasten-table-grip"
          aria-label={`Move ${titleOf(note)}`}
          title="Drag to move this row, click for its menu. With the keyboard, Alt and the up or down arrow."
          onClick={(e) => {
            e.stopPropagation();
            tools.menu(note, e.clientX, e.clientY);
          }}
          onDragStart={(e) => tools.startDrag(e, note)}
        >
          <Icon name="grip" className="size-3.5" />
        </span>
      )}
      <input
        type="checkbox"
        tabIndex={-1}
        className="kasten-table-pick"
        aria-label={`Select ${titleOf(note)}`}
        checked={selected}
        onChange={() => {}}
        // The keys stay with the row, not with its box.
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          ctx.activate(row, col);
          tools.pick(note.path, e.shiftKey);
        }}
      />
      {tree && <FoldToggle note={note} fold={fold} ctx={ctx} />}
      <span className="kasten-table-icon" aria-hidden="true">
        <IconOrEmoji icon={iconOf(note)} />
      </span>
      {editing ? (
        <TitleRename path={note.path} title={titleOf(note)} done={(refocus) => ctx.done(note.path, "title", null, refocus)} />
      ) : (
        <span className="kasten-table-title" title={titleOf(note)}>
          {titleOf(note)}
        </span>
      )}
      <span className="kasten-table-row-tools">
        <IconButton
          icon="peek-side"
          size="sm"
          tabIndex={-1}
          label={`Open ${titleOf(note)} beside the table`}
          title="Open beside (Space)"
          data-beside=""
          onClick={(e) => {
            e.stopPropagation();
            ctx.activate(row, col);
            tools.openSide(note.path);
          }}
        />
        <IconButton
          icon="more"
          size="sm"
          tabIndex={-1}
          label={`More for ${titleOf(note)}`}
          title="More"
          aria-haspopup="menu"
          onClick={(e) => {
            e.stopPropagation();
            ctx.activate(row, col);
            const { left, bottom } = e.currentTarget.getBoundingClientRect();
            tools.menu(note, left, bottom + 4);
          }}
        />
      </span>
    </div>
  );
}

/** The ▸ that opens a row's sub-items; a row without any keeps its place. */
function FoldToggle({ note, fold, ctx }: { note: NoteMeta; fold: Fold; ctx: TableCtx }) {
  if (fold === "leaf") return <span className="kasten-table-fold" aria-hidden="true" />;
  const open = fold === "open";
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`kasten-table-fold is-toggle${open ? " is-open" : ""}`}
      aria-label={`${open ? "Collapse" : "Expand"} the sub-items of ${titleOf(note)}`}
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation();
        ctx.sub.current?.toggle(note);
      }}
    >
      <Glyph name="chevron" />
    </button>
  );
}

/** What a built-in field says: a time, a day, or for a project's saved tables the note's project, type or tags. */
function fieldText(key: string, raw: unknown): string {
  switch (key) {
    case "modified":
      return typeof raw === "number" && raw > 0 ? relativeTime(raw) : "";
    case "tags":
      return Array.isArray(raw) ? raw.map((t) => `#${String(t)}`).join(" ") : "";
    case "project":
      return typeof raw === "string" ? raw : "";
    case "type":
      return typeof raw === "string" ? raw.charAt(0).toUpperCase() + raw.slice(1) : "";
    default:
      return readableDate(raw);
  }
}

/** Created, updated or edited (and project, type and tags in a project's tables): shown, not edited. */
function FieldCell(props: CellProps) {
  const { note, column, row, col, active, ctx, id, ranged = false } = props;
  const text = fieldText(column.key, valueOf(note, column.key));
  return (
    <div role="gridcell" id={id} aria-selected={active || ranged} aria-readonly="true" className={cellClass("is-field", props)} onClick={(e) => ctx.press(row, col, e)}>
      <span className="kasten-table-text">{text}</span>
    </div>
  );
}

const BODIES: Record<string, ComponentType<TypeCellProps>> = {
  text: TextCell,
  number: TextCell,
  url: TextCell,
  select: SelectCell,
  multi_select: MultiCell,
  date: DateCell,
  checkbox: CheckCell,
  relation: RelationCell,
};

/** Types whose editor starts from the character typed: text, a day, or a search. */
const TYPED = new Set(["text", "number", "url", "date", "select", "multi_select", "relation"]);

/** What a key does to an active property cell that is not being edited. */
function cellKey(e: KeyboardEvent, type: string, value: unknown, edit: (typed?: string | null) => void, save: (value: unknown) => void): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (type === "checkbox") {
    if (e.key !== "Enter" && e.key !== " ") return false;
    save(!isChecked(value));
    return true;
  }
  if (e.key === "Backspace" || e.key === "Delete") {
    save(null);
    return true;
  }
  if (e.key === "Enter" || e.key === " " || e.key === "F2") {
    edit();
    return true;
  }
  if (e.key.length === 1) {
    edit(TYPED.has(type) ? e.key : null);
    return true;
  }
  return false;
}

/** A formula's value: shown, never edited. Keys that would edit another cell do nothing here; an empty cell says why. */
function FormulaCell(props: CellProps) {
  const { note, column, row, col, active, ctx, id, ranged = false } = props;
  const why = useCellProblem(note.path, column.key);
  const text = formulaText(valueOf(note, column.key));
  return (
    <div role="gridcell" id={id} aria-selected={active || ranged} aria-readonly="true" className={cellClass("is-formula", props)} title={why ?? CALCULATED} data-tip={why ? "" : undefined} onClick={(e) => ctx.press(row, col, e)}>
      {why ? (
        <ProblemChip sentence={why} />
      ) : (
        <>
          {text && <CalculatedCue />}
          <span className="kasten-table-text">{text}</span>
        </>
      )}
    </div>
  );
}

/** A property. One click edits it; Ctrl+click, Shift+click and dragging only
 * pick cells. A box is ticked by a click on the box, and picked beside it. */
function PropCell(props: CellProps) {
  const { note, column, row, col, active, editing, seed, ctx, id, ranged = false, corner = false } = props;
  const def = column.def!;
  const anchor = useRef<HTMLDivElement>(null);
  const [value, save] = usePending(propOf(note.props, column.key) ?? null, (next) => ctx.save(note.path, column.key, next));
  const edit = (typed: string | null = null) => ctx.edit(note.path, column.key, typed);
  const finish = (move: Move = null, refocus = true) => ctx.done(note.path, column.key, move, refocus);
  useCellHandle(ctx, active && !editing, (e) => cellKey(e, def.type, value, edit, save));
  const Body = own(BODIES, def.type) ?? TextCell;
  return (
    <div
      ref={anchor}
      role="gridcell"
      id={id}
      aria-selected={active || ranged}
      className={cellClass(`is-${def.type.replace("_", "-")}`, props)}
      onClick={(e) => {
        // Clicks inside an open editor (its menu too) stay there.
        if (!editing && ctx.press(row, col, e) && def.type !== "checkbox") edit();
      }}
    >
      <Body value={value} def={def} editing={editing} seed={seed} label={`${column.label} of ${titleOf(note)}`} path={note.path} anchor={anchor} save={save} finish={finish} />
      {corner && !editing && <Corner />}
    </div>
  );
}
