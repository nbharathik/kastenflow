// One row of the sidebar's tree: its icon and its name, and nothing more at
// rest. Under the pointer, on the keyboard's row and always on a touch screen
// the arrow takes the icon's place (where the row holds something), and the
// checkbox, "•••" and "+" come in the room that is kept for them.
//
// It has no handlers of its own: the tree hears its clicks, keys and drags
// once for all rows (SideTree.tsx), by `data-row` and `data-do`.

import { memo, useRef, type CSSProperties, type KeyboardEvent } from "react";

import { HIDDEN_LABEL, HiddenMark } from "../../features/hidden-from-ai/HiddenMark";
import { useHiddenFromAi } from "../../features/hidden-from-ai/store";
import { HOLDS_PAGES } from "../../features/workspace/page/new-page-home";
import { useTypedTitle } from "../../features/workspace/page/typed-title";
import { useWorkspace } from "../../features/workspace/store";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { tipIfCut, useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { renameFile } from "./file-acts";
import { NamingField } from "./NamingField";
import { hasMenu } from "./row-menu";
import type { SideRow as Row } from "./rows";
import { rename, useTreeState } from "./tree-state";

/** The steps a row goes in by for each level: small ones, and smaller still deep down, so that a title is never pushed out of sight. */
export const indentOf = (depth: number): number => Math.min(depth, 4) * 14 + Math.min(Math.max(depth - 4, 0), 8) * 5;

const indented = (depth: number) => ({ "--indent": `${indentOf(depth)}px` }) as CSSProperties;

/** A project that is set aside or finished has a quiet dot. */
const DOTS: Record<string, string> = { Paused: "is-paused", Done: "is-done" };

export const SideRow = memo(function SideRow({ row, menuOpen }: { row: Row; menuOpen: boolean }) {
  const { current, picked } = useRowState(row.id);
  const keys = useRowList()?.keys;
  const renaming = useTreeState((s) => s.renaming === row.id);
  const { kind, title, note } = row;
  const typed = useTypedTitle(kind === "note" ? row.path : null);
  const folder = kind === "folder";
  const hidden = useHiddenFromAi(kind === "note" || kind === "file" || folder ? row.path : null, folder);
  const pickable = note !== null && kind === "note";
  const adds = kind === "note" && note !== null && HOLDS_PAGES.has(note.kind);
  const dot = kind === "note" && row.extra ? DOTS[row.extra] : undefined;
  if (kind === "none") {
    return (
      <div className="ui-row side-row side-none" style={indented(row.depth)}>
        {title}
      </div>
    );
  }
  if (kind === "naming") return <NamingField />;
  return (
    <div
      id={keys?.domId(row.id)}
      role="treeitem"
      aria-label={title}
      aria-description={[kind === "file" && row.extra, hidden && HIDDEN_LABEL].filter(Boolean).join(", ") || undefined}
      aria-level={row.depth + 2}
      aria-expanded={row.fold !== null ? row.open : undefined}
      aria-selected={pickable ? picked : undefined}
      aria-current={row.active ? "page" : undefined}
      data-row={row.id}
      data-flip={row.id}
      data-row-path={kind === "note" || kind === "file" ? (row.path ?? undefined) : undefined}
      data-kind={kind}
      data-current={current ? "" : undefined}
      data-picked={picked ? "" : undefined}
      data-open={row.active ? "" : undefined}
      data-quiet={row.quiet ? "" : undefined}
      draggable={(kind === "note" || kind === "file") && !renaming}
      className="ui-row side-row"
      style={indented(row.depth)}
      onPointerEnter={tipIfCut}
    >
      {pickable && (
        <span className="side-pick" data-pick="">
          <span role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} className="ui-row-check">
            <Icon name="check" className="size-3" strokeWidth={3} />
          </span>
        </span>
      )}
      {kind !== "more" && (
        <span className="side-lead">
          {row.icon !== null && (
            <span className="side-icon" aria-hidden="true">
              <IconOrEmoji icon={row.icon} />
            </span>
          )}
          {row.fold !== null && (
            <button type="button" tabIndex={-1} data-do="fold" className={`side-fold ${row.icon === null ? "is-shown" : ""}`} aria-label={`${row.open ? "Collapse" : "Expand"} ${title}`}>
              <Icon name="chevron" className="side-chevron size-3.5" />
            </button>
          )}
        </span>
      )}
      {renaming ? (
        <RenameField row={row} />
      ) : (
        <span className="ui-row-title side-title" data-cuts={kind === "note" || kind === "view" ? "" : undefined} data-row-title={kind === "note" ? "" : undefined} title={kind === "file" ? `${title} (${row.extra})` : kind === "folder" ? row.path! : undefined}>
          {typed ?? title}
        </span>
      )}
      {(row.pinned || dot || (hidden && !folder)) && !renaming && (
        <span className="side-marks">
          {dot && <span role="img" aria-label={row.extra!} title={row.extra!} className={`side-dot ${dot}`} />}
          {row.pinned && (
            <span role="img" aria-label="Pinned" title="Pinned" className="side-pin">
              <Icon name="pin" className="size-3.5 rotate-45" />
            </span>
          )}
          <HiddenMark path={row.path} />
        </span>
      )}
      {folder && (
        <span className="side-marks">
          <HiddenMark path={row.path} folder />
          <span className="side-count">{row.extra}</span>
        </span>
      )}
      {hasMenu(row) && !renaming && (
        <span className="ui-row-actions side-actions">
          <button type="button" data-do="menu" aria-label={`More for ${title}`} title={`More for ${title}`} aria-haspopup="menu" aria-expanded={menuOpen} className="ui-icon-btn is-sm">
            <Icon name="more" className="size-4" />
          </button>
          {adds && (
            <button
              type="button"
              // For the pointer: the row's menu has the same for the keys, so it is no stop of its own.
              tabIndex={-1}
              data-do="add"
              aria-label={note!.kind === "project" ? `Add a page to ${title}` : `Add a sub-page to ${title}`}
              title={note!.kind === "project" ? "Add a page" : "Add a sub-page"}
              className="ui-icon-btn is-sm"
            >
              <Icon name="plus" className="size-3.5" />
            </button>
          )}
        </span>
      )}
    </div>
  );
});

/** The row's title while it is typed. Enter and a click elsewhere keep it; Escape leaves the old one. */
function RenameField({ row }: { row: Row }) {
  const field = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const was = row.note ? row.note.title : row.title;
  const finish = (keep: boolean) => {
    if (done.current || !field.current) return;
    done.current = true;
    const title = field.current.value.trim();
    rename(null);
    if (!keep || !title || title === was) return;
    if (row.note) void useWorkspace.getState().rename(row.path!, title);
    else renameFile(row, title);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
    event.preventDefault();
    event.stopPropagation();
    // The keys go on from the row, which keeps its place in the list.
    const list = event.currentTarget.closest<HTMLElement>("[data-list-keys]");
    finish(event.key === "Enter");
    list?.focus({ preventScroll: true });
  };
  return (
    <input
      ref={field}
      autoFocus
      defaultValue={was}
      aria-label={`New title for ${row.title}`}
      spellCheck={false}
      className="side-field"
      onFocus={(event) => event.currentTarget.select()}
      // Another window coming to the front takes nothing away: the field still has the focus here.
      onBlur={(event) => event.currentTarget !== document.activeElement && finish(true)}
      onKeyDown={onKeyDown}
    />
  );
}
