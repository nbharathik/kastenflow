// The one way to move in a list, open, look beside, pick and act, the same in
// every list, table, gallery and board:
//
//   ↑ ↓ K J (← → in a gallery or board), Home, End, PgUp, PgDn   move
//   Enter (with Ctrl, Alt or Shift: as a click with it)           open
//   Space                                                         open beside, and the page follows; held, only a glance
//   → ←                                                           open beside, close; on a group's header: unfold, fold
//   X, Ctrl+Space, Shift+↑ ↓, Ctrl+A                              pick one, a run, all in sight
//   Esc                                                           let go: picked, then beside, then the row
//   C, /                                                          a new one, filter
//   S D M T Del, Ctrl+K                                           act on what is picked, or on the current row
//   others                                                        what the view gives in `keys`
//
// In a list of to-dos Space ticks (`onTick`) and → is the way to open beside.
// A held key goes on moving; whatever acts does it once for each press.
//
// The focus stays on the list itself and `aria-activedescendant` names the
// current row (rather than moving the focus from row to row): a row scrolled
// out of a windowed list, or trashed, never takes the focus with it, and a
// step draws two rows again, not the list. The keys act only when they are
// free: never in a text field, the editor, a menu or a dialog.
//
// What it does is in list-core.ts; this file keeps the state where each row
// can read its own part of it, and listens.

import { useEffect, useId, useLayoutEffect, useMemo, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { usePrefs } from "../features/workspace/prefs";
import { wentTo as pathWentTo } from "../features/workspace/went";
import { inFocusedPane, modalOpen, typingIn } from "../lib/keys";
import { commandOf, EMPTY, findRow, follow, goTo, pick, pickTo, repeats, run, settle, shapeOf, subjects, type ListAction, type ListCommand, type ListGroup, type ListLayout, type ListShape, type ListState } from "./list-core";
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
  /** The one list its view is about: its keys work before it has been clicked, while nothing else has the focus. Off unless said, as only one list on a screen may be it. */
  main?: boolean;
  onOpen?(id: string, event: OpenEvent): void;
  /** Shows a row's page beside the list, or closes it (null). Without it Space and → are left alone. */
  onPeek?(id: string | null): void;
  /** The row open beside, when the view keeps that itself. */
  peek?: string | null;
  /** A list of to-dos: Space ticks them (every picked one, or else the current one) instead of opening beside. */
  onTick?(ids: string[]): void;
  /** Rows can be picked: checkboxes, X, Ctrl+Space, Shift+arrows and Ctrl+A. */
  pickable?: boolean;
  /** The picked rows, when the view keeps them itself. */
  picked?: readonly string[];
  onPicked?(ids: string[]): void;
  /** Picks everything, where the list holds only the first of many rows (a "Show more" at its foot). */
  onPickAll?(): void;
  /** Rows that can be picked, where some of them cannot (a "Show more" among the pages). */
  mayPick?(id: string): boolean;
  /** A picked row that is out of sight and not gone: in a tree, under a row that was folded. It stays picked. */
  staysPicked?(id: string): boolean;
  /** The id a row that is gone has now, as its page was renamed or moved; null for one that is gone. Only where an id is not the page's path itself: those are followed without it. */
  wentTo?(id: string): string | null;
  /** Makes a new one; `near` is the row or header the keys are on. */
  onNew?(near: string | null): void;
  onFilter?(): void;
  /** Folds or opens a group. */
  onFold?(group: string, folded: boolean): void;
  /** Enter on a group's header, where the group has a page of its own; false when it has none, and the header folds. */
  onOpenGroup?(group: string, event: OpenEvent): boolean;
  /** For a tree, whose rows hold rows: what → (`right`) and ← do on a row or a header. The row to go to, or null when it folded, unfolded or did nothing. */
  onSide?(id: string, right: boolean): string | null;
  /** What the letters, Del and Ctrl+K do. Only the keys of the actions given here are taken. */
  actions?: Partial<Record<ListAction, (ids: string[]) => void>>;
  /** Keys of the view's own, by what they type in lower case ("p", "1", " ") or their name ("Escape"). They come before the list's own meaning
   * and act once for each press; letters and digits only while single letters are on. Each gets what is picked, or else the current
   * row, and may get nothing. */
  keys?: Partial<Record<string, (ids: string[]) => void>>;
  /** A row's own menu, on right-click and the menu key. */
  onMenu?(id: string, at: { x: number; y: number }): void;
  /** A group's header has a menu as well: `onMenu` gets its id. */
  headMenus?: boolean;
  /** A row's name, for finding it by typing while single letters are off. */
  textOf?(id: string): string;
  /** Gets a row's page ready, as it is about to be opened. */
  prefetch?(id: string): unknown;
}

/** While a key is held, the page beside follows at most this often. */
const FOLLOW_MS = 120;
/** Letters typed closer together than this are one word. */
const TYPED_MS = 700;
/** Space held longer than this was a glance: letting go closes the page beside. */
const GLANCE_MS = 250;
/** How long a view may take to show the page it was asked for. */
const ANSWER_MS = 3000;

/** A popup or a control with keys of its own, inside a list or its view. */
const POPUP = '[role="menu"], [role="listbox"], [role="dialog"], [role="tree"], .kasten-popup';
const CONTROL = 'button, a[href], summary, [role="button"], [role="tab"], [role="switch"], [role="slider"], [role="separator"]';
/** A page or a project open beside a list, or over it. */
const BESIDE = ".kasten-peek-side, .kasten-peek-center";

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
  /** What the keys move among: the rows on the page. */
  shape: ListShape = shapeOf([]);
  /** The same for what is being drawn, a moment earlier: rows and headers read this one. */
  drawn: ListShape = this.shape;
  /** Whether the focus is in the list. It stays set when the part that had it is taken away. */
  focused = false;
  private listeners = new Set<() => void>();
  private typed = { text: "", at: 0 };
  private follow: { timer?: ReturnType<typeof setTimeout>; at: number } = { at: -Infinity };
  /** What the view was asked to show beside and has not answered yet, oldest first. */
  private asked: { id: string | null; at: number }[] = [];
  /** The key that last did something, while it is held. */
  private held: string | null = null;
  /** When the Space that opened the page beside was pressed, while it is held. */
  private glance: number | null = null;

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

  /** Takes the state, tells the rows it touches, and says what changed. `peeks`: also what is beside. */
  set(next: ListState, peeks = true): void {
    const was = this.state;
    const { mayPick } = this.options;
    if (mayPick && next.picked !== was.picked && ![...next.picked].every(mayPick)) next = { ...next, picked: new Set([...next.picked].filter(mayPick)) };
    if (next === was) return;
    this.state = next;
    for (const listener of [...this.listeners]) listener();
    if (next.picked !== was.picked) this.options.onPicked?.([...next.picked]);
    if (peeks && next.peek !== was.peek) this.sayPeek(next.peek);
  }

  /** Takes what the view itself set, without telling it back. */
  adopt(patch: Partial<ListState>): void {
    clearTimeout(this.follow.timer);
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  /** The view shows `id` beside. Where that only answers an earlier request, the list has moved on since and keeps to its own row. */
  shown(id: string | null): void {
    const now = performance.now();
    this.asked = this.asked.filter((ask) => now - ask.at < ANSWER_MS);
    const ask = this.asked.findIndex((ask) => ask.id === id);
    this.asked = ask < 0 ? [] : this.asked.slice(ask + 1);
    if (ask >= 0 || id === this.state.peek) return;
    // The page beside went on by itself (its next and previous): the keys go with it.
    const place = id === null || this.state.peek === null ? undefined : this.shape.at.get(id);
    this.adopt(place === undefined ? { peek: id } : { peek: id, current: id, place, run: null });
    if (place !== undefined) this.reveal(id);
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
      if (this.options.peek !== undefined) this.asked.push({ id: this.state.peek, at: this.follow.at });
      this.options.onPeek?.(this.state.peek);
    };
    const wait = id === null ? 0 : FOLLOW_MS - (performance.now() - this.follow.at);
    if (wait <= 0) say();
    else this.follow.timer = setTimeout(say, wait);
  }

  /** The rows changed. */
  reshape(shape: ListShape): void {
    if (shape === this.shape) return;
    const was = this.shape;
    const { current } = this.state;
    this.shape = shape;
    const { staysPicked, wentTo = pathWentTo } = this.options;
    // A page that is renamed while it is open beside, as by its first title, stays open.
    const followed = follow(this.state, shape, wentTo);
    let next = settle(followed, shape, was, staysPicked);
    // What one does in the page beside may take its row out of the list, such as another status: that page stays too. Only the list's own keys go on to the next.
    const left = next.peek !== followed.peek && !this.focused && document.querySelector(BESIDE) !== null;
    if (left) next = { ...next, peek: null };
    if (next !== this.state) this.set(next, !left);
    else for (const listener of [...this.listeners]) listener();
    // Its new name put the row elsewhere in the list.
    if (this.focused && followed.current !== current) this.reveal();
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

  /** Puts the keys on a row whose own button was pressed. The page beside stays. */
  stand(id: string): void {
    if (id !== this.state.current && this.shape.at.has(id)) this.set({ ...this.state, current: id, place: this.shape.at.get(id)!, run: null });
  }

  /** Takes the focus back when what had it in the list is gone: a button in a row that moved to another group, or scrolled away. */
  keepFocus(): void {
    if (this.focused && (document.activeElement === null || document.activeElement === document.body)) this.focus();
  }

  open(id: string, event: OpenEvent): void {
    if (this.shape.heads.has(id)) return void (this.options.onOpenGroup?.(id, event) || this.fold(id));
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
        // Ctrl+K is search everywhere; it means "everything for these" only while the bar for picked rows says so.
        if (command.action === "all" && this.state.picked.size === 0) return false;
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
        if (command.type === "peek" && options.onTick && shape.where.has(state.current ?? "")) {
          options.onTick(this.subjects());
          return true;
        }
        if (command.type === "pick-all" && options.pickable && options.onPickAll) {
          options.onPickAll();
          return true;
        }
        if (options.onSide && command.type === "go" && (command.to === "left" || command.to === "right")) {
          if (state.current === null) return false;
          const to = options.onSide(state.current, command.to === "right");
          if (to !== null) this.goTo(to, false);
          return true;
        }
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
    // Behind a dialog nothing is, even where the focus has not moved to it yet; a list in the dialog is.
    if (modalOpen() && !el.closest('[aria-modal="true"]')) return false;
    if (el.contains(target)) return target.closest(`[data-list-keys], ${POPUP}`) === el;
    if (!this.options.main || modalOpen() || !inFocusedPane(el)) return false;
    if (target === document.body || target === document.documentElement) return true;
    // Elsewhere in the same view, but not in another list or something with keys of its own.
    const view = el.closest(".kasten-pane");
    return view !== null && view.contains(target) && !target.closest(`[data-list-keys], ${POPUP}`);
  }

  /** What the view itself does with a key, if anything. */
  private own(event: KeyboardEvent): ((ids: string[]) => void) | undefined {
    if (event.ctrlKey || event.metaKey || event.altKey) return undefined;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    // Shift is part of typing a digit on some keyboards (French), and of nothing else here.
    if (event.shiftKey && !/^\d$/.test(key)) return undefined;
    if (/^[\p{L}\d]$/u.test(key) && !usePrefs.getState().singleKeys) return undefined;
    const { keys } = this.options;
    return keys && Object.hasOwn(keys, key) ? keys[key] : undefined;
  }

  /** The one listener, on the document: after React's own handlers, before the window's shortcuts. */
  readonly onKey = (event: KeyboardEvent): void => {
    if (!event.repeat) this.held = null;
    // Still down since it did something, wherever the focus went: not a second row trashed, nor "ccc" in the field C opened.
    else if (event.key === this.held) return event.preventDefault();
    if (!this.hears(event)) return;
    const target = event.target as Element;
    const own = this.own(event);
    if (own) {
      // Enter and Space on a button are the button's.
      if ((event.key === " " || event.key === "Enter") && target !== this.el && target.closest(CONTROL)) return;
      event.preventDefault();
      // Held since before it was this list's.
      if (event.repeat) return;
      this.held = event.key;
      return own(this.subjects());
    }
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
    const steady = repeats(command, this.shape.layout);
    // Held since before it was this list's.
    if (event.repeat && !steady) return event.preventDefault();
    const { peek } = this.state;
    if (!this.press(command, event)) return;
    event.preventDefault();
    if (!steady) this.held = event.key;
    if (command.type === "peek" && peek === null && this.state.peek !== null) this.glance = event.timeStamp;
    this.byKeys(true);
    // A new row or a filter puts the focus where it wants it.
    if (command.type === "go" || command.type === "extend" || command.type === "find") this.focus();
  };

  readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === this.held) this.held = null;
    if (event.key !== " " || this.glance === null) return;
    // By when the keys themselves went down and up: drawing the page may take longer than a short press.
    const long = event.timeStamp - this.glance > GLANCE_MS;
    this.glance = null;
    if (long && this.state.peek !== null) this.set({ ...this.state, peek: null });
  };

  /** For a field above the list (a filter, a search): ↑ ↓ move in the list and Enter opens, while the letters go on into the field. Returns whether the key was one. */
  readonly onFieldKey = (event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "preventDefault"> & { isComposing?: boolean; repeat?: boolean }): boolean => {
    if (event.isComposing || !/^(?:Arrow(?:Up|Down)|Page(?:Up|Down)|Enter)$/.test(event.key)) return false;
    const command = commandOf(event, false);
    if (!command || command.type === "extend") return false;
    if (!(event.repeat && command.type === "open") && !this.press(command, event)) return false;
    event.preventDefault();
    this.lead();
    return true;
  };

  /** A field outside the list drives it: the current row shows although the focus is not in the list, until the field is left. */
  readonly lead = (): void => {
    this.byKeys(true);
    const { el } = this;
    if (!el || el.hasAttribute("data-led") || el.contains(document.activeElement)) return;
    el.setAttribute("data-led", "");
    document.activeElement?.addEventListener("blur", () => el.removeAttribute("data-led"), { once: true });
  };

  /** Whether the keyboard was used last: the current row then shows its ring, and the pointer's row does not light up as well. */
  byKeys(on: boolean): void {
    this.el?.toggleAttribute("data-by-keys", on);
  }
}

/** Sent by what opened a row beside without the list (the open button, shell/open-button), from the row: the keys go on from there. */
export const ROW_OPENED = "kasten-row-opened";

/** The keys of one list. Give the result to `RowList`; read what is picked with `useListState`. */
export function useListKeys(options: ListOptions): ListKeys {
  const uid = useId();
  const [keys] = useState(() => new ListKeys(`list${uid.replace(/[^\w-]/g, "")}`, options));
  const { rows, layout, columns, peek, picked } = options;
  const shape = useMemo(() => shapeOf(rows, { layout, columns }), [rows, layout, columns]);

  // Read by the list as it draws, and by the keys later: always the last ones given.
  keys.options = options;
  keys.drawn = shape;
  // Before the first paint and before any key: what the keys move among is what was drawn.
  useLayoutEffect(() => void keys.reshape(shape), [keys, shape]);
  // A view that keeps the peek or the picks itself tells the list when they change, not on each draw.
  useLayoutEffect(() => {
    if (peek !== undefined) keys.shown(peek);
  }, [keys, peek]);
  useLayoutEffect(() => {
    if (picked && (picked.length !== keys.state.picked.size || picked.some((id) => !keys.state.picked.has(id)))) keys.adopt({ picked: new Set(picked), run: null });
  }, [keys, picked]);

  useEffect(() => {
    document.addEventListener("keydown", keys.onKey);
    document.addEventListener("keyup", keys.onKeyUp);
    return () => {
      document.removeEventListener("keydown", keys.onKey);
      document.removeEventListener("keyup", keys.onKeyUp);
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

/** For the text field that filters or drives a list: spread it on the input. ↑ ↓ move in the list, Enter opens, the current row shows, and screen readers hear it while the focus stays in the field. */
export function useListField(keys: ListKeys, popup: "listbox" | "grid" | "tree" = "listbox") {
  const current = useListState(keys, (s) => s.current);
  const some = useListState(keys, () => keys.drawn.order.length > 0);
  return {
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-haspopup": popup,
    "aria-expanded": some,
    "aria-controls": keys.uid,
    "aria-activedescendant": current === null ? undefined : keys.domId(current),
    onKeyDown: (event: ReactKeyboardEvent) => void keys.onFieldKey(event),
    onFocus: keys.lead,
  } as const;
}
