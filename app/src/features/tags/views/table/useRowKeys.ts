// The keys that are about whole rows, the same as in every list of pages: on a
// row's title the letters pick it, open it beside, make a new one and act on
// it; in the other cells letters are typing, so only the keys with Ctrl do.
// "/" is left to the view's bar, which searches. What is open beside the table
// follows the active row, at most every 120 ms.

import { useEffect, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";

import { inFocusedPane, modalOpen, typingIn } from "../../../../lib/keys";
import { usePrefs } from "../../../workspace/prefs";
import type { NoteMeta } from "../../../../lib/vault/types";
import { commandOf, type ListCommand } from "../../../../ui/list-core";
import { ROW_OPENED } from "../../../../ui/useListKeys";
import type { PageActions } from "../../../pick/use-page-actions";
import { titleOf } from "../../../workspace/names";
import { openBeside, useBeside } from "../beside";
import { useLatest } from "./context";
import type { Grid } from "./useGrid";
import type { Selection } from "./useSelection";

const FOLLOW_MS = 120;
/** Space held longer than this only shows the page while it is down. */
const GLANCE_MS = 250;
/** Letters typed closer together than this are one name. */
const FIND_MS = 800;

interface Args {
  scroller: RefObject<HTMLElement | null>;
  grid: Grid;
  rows: readonly NoteMeta[];
  selection: Selection;
  asked: PageActions;
  /** Opens the field for a new row, near this one. */
  onNew(near: number | null): void;
}

export interface RowKeys {
  /** Answers a key pressed in the table; true when it did. */
  onKeyDown(event: ReactKeyboardEvent<HTMLElement>): boolean;
  onKeyUp(event: ReactKeyboardEvent<HTMLElement>): void;
}



export function useRowKeys(args: Args): RowKeys {
  const beside = useBeside();
  const latest = useLatest({ ...args, beside });
  // Set by the keys that move, so that a click, which opens the page itself, is not followed as well.
  const moved = useRef(false);
  const glance = useRef<number | null>(null);
  const typed = useRef({ text: "", at: 0 });

  const { at } = args.grid;
  const activePath = at ? (args.rows[at.row]?.path ?? null) : null;
  const shown = useRef(0);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (activePath === null || latest.current.beside === null || latest.current.beside === activePath) return;
    const follow = () => {
      shown.current = performance.now();
      if (latest.current.beside !== null) openBeside(activePath);
    };
    const wait = FOLLOW_MS - (performance.now() - shown.current);
    if (wait <= 0) return follow();
    const timer = setTimeout(follow, wait);
    return () => clearTimeout(timer);
  }, [activePath, latest]);

  const keys = useMemo(() => {
    /** The next row whose title starts with what was typed. */
    const find = (char: string, now: number) => {
      const { rows, grid } = latest.current;
      const text = now - typed.current.at < FIND_MS ? typed.current.text + char : char;
      typed.current = { text, at: now };
      const same = [...text].every((c) => c === text[0]);
      const want = same ? text[0]! : text;
      const from = (grid.at?.row ?? -1) + (same ? 1 : 0);
      for (let i = 0; i < rows.length; i++) {
        const row = (Math.max(0, from) + i) % rows.length;
        if (titleOf(rows[row]!).trim().toLowerCase().startsWith(want)) return grid.select({ row, col: 0 });
      }
    };

    /** Does what a key asks of the rows; false when it is not one of theirs here. */
    const run = (command: ListCommand, repeat: boolean, now: number): boolean => {
      const { grid, rows, selection, asked, beside, onNew } = latest.current;
      const { at } = grid;
      const note = at ? rows[at.row] : undefined;
      const onRow = !at || (at.col === 0 && !grid.ranged);
      // Ctrl+K in another cell is the window's own, unless rows are picked.
      const byCtrl = command.type === "pick-all" || (command.type === "act" && command.action === "all" && selection.chosen.length > 0);
      if (!onRow && !byCtrl) return false;
      const step = (by: 1 | -1) => {
        const row = at ? at.row + by : 0;
        moved.current = true;
        if (row >= 0 && row < rows.length) grid.select({ row, col: 0 });
      };
      switch (command.type) {
        case "go":
        case "extend":
          if (command.to !== "up" && command.to !== "down") return false;
          if (command.type === "extend" && note) selection.api.extend(note.path, command.to === "down" ? 1 : -1);
          step(command.to === "down" ? 1 : -1);
          return true;
        case "pick":
          if (!note) return false;
          if (!repeat) selection.api.pick(note.path, false);
          return true;
        case "pick-all":
          selection.api.selectAll();
          return true;
        case "peek":
          if (!note) return false;
          if (repeat) return true;
          if (beside === note.path) openBeside(null);
          else {
            glance.current = now;
            openBeside(note.path);
          }
          return true;
        case "let-go":
          if (asked.asking) asked.ask(null);
          else if (selection.picked.paths.size > 0) selection.api.clear();
          else if (beside !== null) openBeside(null);
          else return false;
          return true;
        case "new":
          if (!repeat) onNew(at?.row ?? null);
          return true;
        case "act": {
          const paths = selection.chosen.length > 0 ? selection.chosen.map((n) => n.path) : note ? [note.path] : [];
          const act = asked.actions[command.action];
          if (paths.length === 0 || !act) return false;
          if (!repeat) act(paths);
          return true;
        }
        case "find":
          find(command.char, now);
          return true;
        default:
          return false;
      }
    };

    return {
      onKeyDown(event: ReactKeyboardEvent<HTMLElement>): boolean {
        const { grid, selection } = latest.current;
        if (event.nativeEvent.isComposing || grid.editing) return false;
        const command = commandOf(event, usePrefs.getState().singleKeys);
        if (event.target !== event.currentTarget) {
          // A row's checkbox has the focus after a tick by Tab and Space: Escape still lets go.
          const inRows = (event.target as Element).closest(".kasten-table-pick, .kasten-table-body button") !== null;
          if (command?.type !== "let-go" || !inRows) return false;
          event.preventDefault();
          if (selection.picked.paths.size > 0) selection.api.clear();
          grid.focus();
          return true;
        }
        // Every arrow that moves the active row is followed by what is open beside.
        if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(event.key)) moved.current = true;
        if (!command || command.type === "open") return false;
        // The plain arrows are the grid's own.
        if (command.type === "go" && event.key.startsWith("Arrow")) return false;
        // Ctrl+Space picks the row from any of its cells.
        if (command.type === "pick" && event.ctrlKey && grid.at) {
          const note = latest.current.rows[grid.at.row];
          if (note && !event.repeat) selection.api.pick(note.path, false);
          event.preventDefault();
          return true;
        }
        if (!run(command, event.repeat, event.timeStamp)) return false;
        event.preventDefault();
        return true;
      },
      onKeyUp(event: Pick<KeyboardEvent, "key" | "timeStamp">) {
        if (event.key !== " " || glance.current === null) return;
        const long = event.timeStamp - glance.current > GLANCE_MS;
        glance.current = null;
        if (long) openBeside(null);
      },
      /** A key pressed while nothing on the page has the focus: the table in the focused pane answers. */
      onDocument(event: KeyboardEvent) {
        const { grid, scroller } = latest.current;
        const el = scroller.current;
        const nowhere = event.target === document.body || event.target === document.documentElement;
        if (!el || !nowhere || event.defaultPrevented || event.isComposing || typingIn(event.target) || modalOpen() || !inFocusedPane(el)) return;
        // A table that stands in a page with other things waits for a click.
        if (grid.editing || el.closest(".kasten-page-editor")) return;
        const command = commandOf(event, usePrefs.getState().singleKeys);
        if (!command || command.type === "open" || command.type === "find") return;
        if (!run(command, event.repeat, event.timeStamp)) return;
        event.preventDefault();
        if (command.type === "go" || command.type === "extend" || command.type === "pick") grid.focus();
      },
    };
  }, [latest]);

  // A row opened with the button at its icon: the keys go on from there.
  const { scroller } = args;
  useEffect(() => {
    const el = scroller.current;
    const goOn = (event: Event) => {
      const path = (event.target as HTMLElement).closest<HTMLElement>("[data-opens]")?.dataset.opens;
      const row = latest.current.rows.findIndex((note) => note.path === path);
      if (row >= 0) latest.current.grid.ctx.activate(row, 0);
    };
    el?.addEventListener(ROW_OPENED, goOn);
    return () => el?.removeEventListener(ROW_OPENED, goOn);
  }, [scroller, latest]);

  // Escape lets go of the picked rows from anywhere (the bar's own buttons, say); an open panel takes it first.
  const holds = args.selection.picked.paths.size > 0 && !args.asked.asking;
  useEffect(() => {
    if (!holds) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !typingIn(event.target)) latest.current.selection.api.clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [holds, latest]);

  useEffect(() => {
    document.addEventListener("keydown", keys.onDocument);
    return () => document.removeEventListener("keydown", keys.onDocument);
  }, [keys]);
  return keys;
}
