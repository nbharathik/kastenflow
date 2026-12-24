// The one way to move in a list, open, look beside, pick and act, the same in
// every list, table, gallery and board:
//
//   ↑ ↓ K J (← → in a gallery or board), Home, End, PgUp, PgDn   move
//   Enter (with Ctrl, Alt or Shift: as a click with it)           open
//   Space                                                         open beside, and the page follows
//   X, Shift+↑ ↓, Ctrl+A                                          pick one, a run, all
//   Esc                                                           let go: picked, then beside, then the row
//   C, /                                                          a new one, filter
//   S D M T Del, Ctrl+K                                           act on what is picked, or on the current row
//   ← →                                                           in a grouped list: to the header, fold, open
//
// The focus stays on the list itself and `aria-activedescendant` names the
// current row (rather than moving the focus from row to row): a row scrolled
// out of a windowed list, or trashed, never takes the focus with it, and a
// step draws two rows again, not the list. The keys act only when they are
// free: never in a text field, the editor, a menu or a dialog.
//
// What it does is in list-core.ts; this file keeps the state where each row
// can read its own part of it, and listens.

import { useEffect, useId, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";

import { usePrefs } from "../features/workspace/prefs";
import { inFocusedPane, modalOpen, typingIn } from "../lib/keys";
import { commandOf, EMPTY, findRow, goTo, pick, pickTo, run, settle, shapeOf, subjects, type ListAction, type ListCommand, type ListGroup, type ListLayout, type ListShape, type ListState } from "./list-core";
import { createPrefetcher, type Prefetcher } from "./usePrefetch";

export type { ListAction, ListGroup, ListLayout, ListState } from "./list-core";

/** The modifiers and button of the click or key that opens a row, for `howFrom`. */
export type OpenEvent = Pick<MouseEvent, "ctrlKey" | "metaKey" | "altKey" | "shiftKey"> & { button?: number };

export interface ListOptions {
  /** The rows' ids in the order drawn, or the groups they stand in. Keep the array while nothing changed (`useMemo`). */
  rows: readonly string[] | readonly ListGroup[];
  layout?: ListLayout;
  /** Cards side by side in a gallery. */
  columns?: number;
  /** The one list its view is about: its keys work before it has been clicked, while nothing else has the focus. */
  main?: boolean;
  onOpen?(id: string, event: OpenEvent): void;
  /** Shows a row's page beside the list, or closes it (null). Without it Space is left alone. */
  onPeek?(id: string | null): void;
  /** The row open beside, when the view keeps that itself. */
  peek?: string | null;
  /** Rows can be picked: checkboxes, X, Shift+arrows and Ctrl+A. */
  pickable?: boolean;
  /** The picked rows, when the view keeps them itself. */
  picked?: readonly string[];
  onPicked?(ids: string[]): void;
  /** Makes a new one; `near` is the row or header the keys are on. */
  onNew?(near: string | null): void;
  onFilter?(): void;
  /** Folds or opens a group. */
  onFold?(group: string, folded: boolean): void;
  /** What the letters, Del and Ctrl+K do. Only the keys of the actions given here are taken. */
  actions?: Partial<Record<ListAction, (ids: string[]) => void>>;
  /** A row's own menu, on right-click and the menu key. */
  onMenu?(id: string, at: { x: number; y: number }): void;
  /** A row's name, for finding it by typing while single letters are off. */
  textOf?(id: string): string;
  /** Gets a row's page ready, as it is about to be opened. */
  prefetch?(id: string): unknown;
}

/** While a key is held, the page beside follows at most this often. */
const FOLLOW_MS = 120;
/** Letters typed closer together than this are one word. */
const TYPED_MS = 700;

/** A popup or a control with keys of its own, inside a list or its view. */
const POPUP = '[role="menu"], [role="listbox"], [role="dialog"], [role="tree"], .kasten-popup';
const CONTROL = 'button, a[href], summary, [role="button"], [role="tab"], [role="switch"], [role="slider"], [role="separator"]';

/** Turns an id (often a path) into one an element can have. */
const domSafe = (id: string) => id.replace(/[\s%]/g, (c) => encodeURIComponent(c));

/** A list's keys and what they are on. Made by useListKeys, given to RowList. */
export class ListKeys {
  /** The list's element, while it is drawn. */
  el: HTMLElement | null = null;
  /** Parts that draw only the rows in view (RowWindow): each scrolls to a row it holds. */
  readonly windows = new Set<(id: string) => boolean>();
  readonly prefetcher: Prefetcher = createPrefetcher(
    (id) => this.options.prefetch?.(id),
    (id) => id === this.state.peek,
  );
  state: ListState = EMPTY;
  shape: ListShape = shapeOf([]);
  private listeners = new Set<() => void>();
  private typed = { text: "", at: 0 };
  private follow: { timer?: ReturnType<typeof setTimeout>; at: number } = { at: -Infinity };

  constructor(
    readonly uid: string,
    public options: ListOptions,
  ) {}

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** The id of a row's element. */
  domId = (id: string) => `${this.uid}-${domSafe(id)}`;

  /** Takes the state, tells the rows it touches, and says what changed. */
  set(next: ListState): void {
    const was = this.state;
    if (next === was) return;
    this.state = next;
    for (const listener of [...this.listeners]) listener();
    if (next.picked !== was.picked) this.options.onPicked?.([...next.picked]);
    if (next.peek !== was.peek) this.sayPeek(next.peek);
  }

  /** Takes what the view itself set, without telling it back. */
  adopt(patch: Partial<ListState>): void {
    clearTimeout(this.follow.timer);
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  /** The list is gone: nothing it planned happens. */
  stop(): void {
    clearTimeout(this.follow.timer);
    this.prefetcher.leave();
  }

  /** Opens beside at once; a run of quick steps opens only every so often and at its end. */
  private sayPeek(id: string | null): void {
    clearTimeout(this.follow.timer);
    const say = () => {
      this.follow.at = performance.now();
      this.options.onPeek?.(this.state.peek);
    };
    const wait = id === null ? 0 : FOLLOW_MS - (performance.now() - this.follow.at);
    if (wait <= 0) say();
    else this.follow.timer = setTimeout(say, wait);
  }

  /** The rows changed. */
  reshape(shape: ListShape): void {
    if (shape === this.shape) return;
    this.shape = shape;
    const next = settle(this.state, shape);
    if (next !== this.state) this.set(next);
    else for (const listener of [...this.listeners]) listener();
  }

  /** Scrolls the current row into view; a windowed list draws it first. */
  reveal(id = this.state.current): void {
    if (id === null) return;
    for (const window of this.windows) if (window(id)) break;
    const show = () => document.getElementById(this.domId(id))?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (document.getElementById(this.domId(id))) show();
    else requestAnimationFrame(show);
  }

  /** Puts the keys on a row, as a click on it does. */
  goTo = (id: string, focus = true): void => {
    this.set(goTo(this.state, this.shape, id));
    this.reveal();
    if (focus) this.focus();
  };

  focus = (): void => this.el?.focus({ preventScroll: true });

  open(id: string, event: OpenEvent): void {
    if (this.shape.heads.has(id)) return this.fold(id);
    this.set(goTo(this.state, this.shape, id));
    this.options.onOpen?.(id, event);
  }

  /** Picks a row or lets go of it; with Shift, every row up to it. */
  pick(id: string, upTo = false): void {
    this.set(upTo ? pickTo(this.state, this.shape, id) : pick(this.state, this.shape, id));
  }

  pickAll = (): void => void this.press({ type: "pick-all" });

  /** Lets go of everything picked. */
  clear = (): void => {
    if (this.state.picked.size > 0) this.set({ ...this.state, picked: new Set(), run: null });
  };

  fold(id: string, folded?: boolean): void {
    const lane = this.shape.lanes[this.shape.heads.get(id) ?? -1];
    if (lane) this.options.onFold?.(id, folded ?? !lane.folded);
  }

  /** The picked rows, or the current one: what an action is for. */
  subjects = (): string[] => subjects(this.state, this.shape);

  /** Rows (or lines of cards) in one screen, for the page keys. */
  private page(): number {
    const row = this.el?.querySelector<HTMLElement>("[data-row]")?.offsetHeight ?? 0;
    let scroller = this.el;
    while (scroller && scroller.scrollHeight <= scroller.clientHeight + 1) scroller = scroller.parentElement;
    const height = scroller?.clientHeight ?? 0;
    return row > 0 && height > 0 ? Math.max(1, Math.floor(height / row) - 2) : 10;
  }

  /** Runs a command; false when it was not for this list. */
  press(command: ListCommand, event: OpenEvent = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }): boolean {
    const { options, state, shape } = this;
    switch (command.type) {
      case "open":
        if (state.current === null || (!options.onOpen && !shape.heads.has(state.current))) return false;
        this.open(state.current, event);
        return true;
      case "new":
        options.onNew?.(state.current);
        return options.onNew !== undefined;
      case "filter":
        options.onFilter?.();
        return options.onFilter !== undefined;
      case "act": {
        const act = options.actions?.[command.action];
        const ids = this.subjects();
        if (!act || ids.length === 0) return false;
        act(ids);
        return true;
      }
      case "find": {
        if (!options.textOf) return false;
        const now = performance.now();
        const text = now - this.typed.at < TYPED_MS ? this.typed.text + command.char : command.char;
        this.typed = { text, at: now };
        const found = findRow(shape, state.current, text, options.textOf);
        if (found === null) return false;
        this.goTo(found, false);
        return true;
      }
      default: {
        const paged = "to" in command && command.to.startsWith("page") ? this.page() : undefined;
        const can = { pick: options.pickable === true, peek: options.onPeek !== undefined, fold: options.onFold !== undefined };
        const done = run(state, shape, command, can, paged);
        if (!done) return false;
        if (done.fold) options.onFold?.(done.fold.id, done.fold.folded);
        this.set(done.state);
        if (command.type === "go" || command.type === "extend") {
          this.reveal();
          if (this.state.current !== null) this.prefetcher.rest(this.state.current);
        }
        return true;
      }
    }
  }

  /** Whether a key pressed now is this list's to answer. */
  private hears(event: KeyboardEvent): boolean {
    const { el } = this;
    const target = event.target as Element | null;
    if (!el || event.defaultPrevented || event.isComposing || typingIn(target) || !target?.closest) return false;
    if (el.contains(target)) return target.closest(`[data-list-keys], ${POPUP}`) === el;
    if (!this.options.main || modalOpen() || !inFocusedPane(el)) return false;
    if (target === document.body || target === document.documentElement) return true;
    // Elsewhere in the same view, but not in another list or something with keys of its own.
    const view = el.closest(".kasten-pane");
    return view !== null && view.contains(target) && !target.closest(`[data-list-keys], ${POPUP}`);
  }

  /** The one listener, on the document: after React's own handlers, before the window's shortcuts. */
  readonly onKey = (event: KeyboardEvent): void => {
    if (!this.hears(event)) return;
    const target = event.target as Element;
    const command = commandOf(event, usePrefs.getState().singleKeys);
    if (!command) return;
    const inside = this.el!.contains(target);
    // Enter and Space on a button are the button's; Esc in a row's buttons comes back to the list.
    if (target !== this.el && target.closest(CONTROL)) {
      if (command.type === "open" || command.type === "peek" || command.type === "find") return;
      if (command.type === "let-go" && inside) {
        event.preventDefault();
        return this.focus();
      }
    }
    if (!this.press(command, event)) return;
    event.preventDefault();
    this.byKeys(true);
    // A new row or a filter puts the focus where it wants it.
    if (command.type === "go" || command.type === "extend" || command.type === "find") this.focus();
  };

  /** For a field above the list (a filter, a search): ↑ ↓ move in the list and Enter opens, while the letters go on into the field. Returns whether the key was one. */
  readonly onFieldKey = (event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "preventDefault"> & { isComposing?: boolean }): boolean => {
    if (event.isComposing || !/^(?:Arrow(?:Up|Down)|Page(?:Up|Down)|Enter)$/.test(event.key)) return false;
    const command = commandOf(event, false);
    if (!command || command.type === "extend" || !this.press(command, event)) return false;
    event.preventDefault();
    this.byKeys(true);
    return true;
  };

  /** Whether the keyboard was used last: the current row then shows its ring, and the pointer's row does not light up as well. */
  byKeys(on: boolean): void {
    this.el?.toggleAttribute("data-by-keys", on);
  }
}

/** The keys of one list. Give the result to `RowList`; read what is picked with `useListState`. */
export function useListKeys(options: ListOptions): ListKeys {
  const uid = useId();
  const [keys] = useState(() => new ListKeys(`list${uid.replace(/[^\w-]/g, "")}`, options));
  const { rows, layout, columns, peek, picked } = options;
  const shape = useMemo(() => shapeOf(rows, { layout, columns }), [rows, layout, columns]);

  // Read by the list as it draws, and by the keys later: always the last ones given.
  keys.options = options;
  // Before the first paint and before any key: what the keys move among is what was drawn.
  useLayoutEffect(() => void keys.reshape(shape), [keys, shape]);
  // A view that keeps the peek or the picks itself tells the list when they change, not on each draw.
  useLayoutEffect(() => {
    if (peek !== undefined && peek !== keys.state.peek) keys.adopt({ peek });
  }, [keys, peek]);
  useLayoutEffect(() => {
    if (picked && (picked.length !== keys.state.picked.size || picked.some((id) => !keys.state.picked.has(id)))) keys.adopt({ picked: new Set(picked), run: null });
  }, [keys, picked]);

  useEffect(() => {
    document.addEventListener("keydown", keys.onKey);
    return () => {
      document.removeEventListener("keydown", keys.onKey);
      keys.stop();
    };
  }, [keys]);
  return keys;
}

/** A part of a list's state, for a bar or a count beside it: draws again only when that part changes. `read` must give the same value for the same state. */
export function useListState<T>(keys: ListKeys, read: (state: ListState) => T): T {
  const get = () => read(keys.state);
  return useSyncExternalStore(keys.subscribe, get, get);
}
