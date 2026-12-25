// How a list answers the keyboard, as plain data: which rows there are and
// how they lie (`shapeOf`), what a key asks for (`commandOf`), and what that
// does to the row the keys are on, the rows picked and the one open beside
// (`run`). No React and no DOM: useListKeys.ts ties it to both.

export type ListLayout = "list" | "gallery" | "board";

/** A group of rows under a header: its id is the header's, and its own among the rows' ids. */
export interface ListGroup {
  id: string;
  items: readonly string[];
  folded?: boolean;
}

export interface ListShape {
  layout: ListLayout;
  columns: number;
  /** Everything drawn, top to bottom: headers too, but not the rows of a folded group. */
  order: readonly string[];
  /** Where each of `order` is in it. */
  at: ReadonlyMap<string, number>;
  /** The groups, or the one run of rows of a list without them. */
  lanes: readonly { head: string | null; items: readonly string[]; folded: boolean }[];
  /** Each row's lane and its place there, folded ones too. */
  where: ReadonlyMap<string, readonly [lane: number, place: number]>;
  /** Each header's lane. */
  heads: ReadonlyMap<string, number>;
}

export interface ShapeOptions {
  layout?: ListLayout;
  /** Cards side by side in a gallery. */
  columns?: number;
}

export function shapeOf(rows: readonly string[] | readonly ListGroup[], { layout = "list", columns = 1 }: ShapeOptions = {}): ListShape {
  const grouped = rows.length > 0 && typeof rows[0] !== "string";
  const lanes = grouped
    ? (rows as readonly ListGroup[]).map((g) => ({ head: g.id, items: g.items, folded: g.folded === true }))
    : [{ head: null, items: rows as readonly string[], folded: false }];
  const order: string[] = [];
  const at = new Map<string, number>();
  const where = new Map<string, readonly [number, number]>();
  const heads = new Map<string, number>();
  lanes.forEach((lane, l) => {
    if (lane.head !== null) {
      heads.set(lane.head, l);
      at.set(lane.head, order.push(lane.head) - 1);
    }
    lane.items.forEach((id, i) => {
      where.set(id, [l, i]);
      if (!lane.folded) at.set(id, order.push(id) - 1);
    });
  });
  return { layout, columns: Math.max(1, columns), order, at, lanes, where, heads };
}

export type Direction = "up" | "down" | "left" | "right" | "first" | "last" | "page-up" | "page-down";

/** What can be done with the picked rows (or the current one) by one key. */
export type ListAction = "status" | "date" | "move" | "tag" | "trash" | "all";

export type ListCommand =
  | { type: "go"; to: Direction }
  | { type: "extend"; to: Direction }
  | { type: "open" | "peek" | "pick" | "pick-all" | "let-go" | "new" | "filter" }
  | { type: "act"; action: ListAction }
  /** A letter typed to find a row by its name, where single letters are off. */
  | { type: "find"; char: string };

type Press = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

const MOVES: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Home: "first",
  End: "last",
  PageUp: "page-up",
  PageDown: "page-down",
};

const LETTERS: Record<string, ListCommand> = {
  j: { type: "go", to: "down" },
  k: { type: "go", to: "up" },
  x: { type: "pick" },
  c: { type: "new" },
  "/": { type: "filter" },
  s: { type: "act", action: "status" },
  d: { type: "act", action: "date" },
  m: { type: "act", action: "move" },
  t: { type: "act", action: "tag" },
};

/** What a key asks of a list, or null for a key that is not a list's. `letters` is the setting for single-letter keys. */
export function commandOf(event: Press, letters: boolean): ListCommand | null {
  const { key } = event;
  // Enter with a modifier still opens: in a tab, beside or in the stack, as a click with it does.
  if (key === "Enter") return { type: "open" };
  if (event.ctrlKey || event.metaKey) {
    if (event.altKey || event.shiftKey) return null;
    // Picks without a letter, for where those are off. (With Cmd the Mac searches itself.)
    if (key === " " && !event.metaKey) return { type: "pick" };
    if (key.toLowerCase() === "a") return { type: "pick-all" };
    if (key.toLowerCase() === "k") return { type: "act", action: "all" };
    // The Mac's own key for "to the trash": its keyboards have no Delete.
    return event.metaKey && key === "Backspace" ? { type: "act", action: "trash" } : null;
  }
  if (event.altKey) return null;
  const to = MOVES[key];
  if (to) return event.shiftKey ? { type: "extend", to } : { type: "go", to };
  // Many keyboards (German, Spanish, Nordic) type it with Shift.
  if (key === "/" && letters) return LETTERS[key]!;
  if (event.shiftKey) {
    const step = letters ? LETTERS[key.toLowerCase()] : undefined;
    return step?.type === "go" ? { type: "extend", to: step.to } : null;
  }
  if (key === " ") return { type: "peek" };
  if (key === "Escape") return { type: "let-go" };
  if (key === "Delete") return { type: "act", action: "trash" };
  if (key.length !== 1) return null;
  return letters ? (LETTERS[key.toLowerCase()] ?? null) : { type: "find", char: key.toLowerCase() };
}

/** Whether a held key goes on doing it: moving does, and nothing that acts, or one long press would trash row after row. */
export function repeats(command: ListCommand, layout: ListLayout): boolean {
  if (command.type === "find") return true;
  if (command.type !== "go" && command.type !== "extend") return false;
  // In a list the sideways arrows open and fold.
  return layout !== "list" || (command.to !== "left" && command.to !== "right");
}

export interface ListState {
  /** The row (or header) the keys are on. */
  current: string | null;
  /** Where that was in the order, for the row that takes its place when it goes. */
  place: number;
  picked: ReadonlySet<string>;
  /** Where a run of picked rows starts, and what was picked before it. */
  run: { from: string; before: ReadonlySet<string> } | null;
  /** The row whose page is open beside the list. */
  peek: string | null;
}

const NONE: ReadonlySet<string> = new Set();
export const EMPTY: ListState = { current: null, place: 0, picked: NONE, run: null, peek: null };

/** Whether the keys stop at `id`: every row, and the header of a group that is folded or has none. */
const stops = (shape: ListShape, id: string) => {
  const lane = shape.lanes[shape.heads.get(id) ?? -1];
  return !lane || lane.folded || lane.items.length === 0;
};

/** The next stop from `place`, one way or the other. */
function along(shape: ListShape, place: number, by: 1 | -1): string | null {
  for (let i = place + by; i >= 0 && i < shape.order.length; i += by) if (stops(shape, shape.order[i]!)) return shape.order[i]!;
  return null;
}

/** One step up or down a gallery's lines, keeping the column; past a group's end, the next group's nearest line. */
function line(shape: ListShape, lane: number, place: number, by: 1 | -1): string | null {
  const { items } = shape.lanes[lane]!;
  const n = shape.columns;
  const next = place + by * n;
  if (next >= 0 && next < items.length) return items[next]!;
  // A last line that is not full: its last card.
  if (by > 0 && Math.floor(place / n) < Math.floor((items.length - 1) / n)) return items.at(-1)!;
  const col = place % n;
  for (let l = lane + by; l >= 0 && l < shape.lanes.length; l += by) {
    const other = shape.lanes[l]!;
    if (other.head !== null && stops(shape, other.head)) return other.head;
    const start = by > 0 ? 0 : Math.floor((other.items.length - 1) / n) * n;
    if (other.items.length > 0) return other.items[Math.min(start + col, other.items.length - 1)]!;
  }
  return null;
}

/** Where `to` leads from `from` (null: the list has not been entered yet). Null when there is nothing that way. */
export function goFrom(shape: ListShape, from: string | null, to: Direction, page = 10): string | null {
  const first = along(shape, -1, 1);
  const last = along(shape, shape.order.length, -1);
  const place = from === null ? undefined : shape.at.get(from);
  if (from === null || place === undefined) return to === "up" || to === "last" ? last : first;
  if (to === "first" || to === "last") return to === "first" ? first : last;
  if (to === "page-up" || to === "page-down") {
    let at = from;
    for (let i = 0; i < page; i++) at = goFrom(shape, at, to === "page-up" ? "up" : "down") ?? at;
    return at;
  }
  const by = to === "down" || to === "right" ? 1 : -1;
  const [lane, spot] = shape.where.get(from) ?? [shape.heads.get(from)!, -1];
  const across = to === "left" || to === "right";
  if (shape.layout === "board") {
    if (!across) return shape.lanes[lane]!.items[spot + by] ?? null;
    for (let l = lane + by; l >= 0 && l < shape.lanes.length; l += by) {
      const { items, head } = shape.lanes[l]!;
      if (head !== null && stops(shape, head)) return head;
      if (items.length > 0) return items[Math.min(Math.max(0, spot), items.length - 1)]!;
    }
    return null;
  }
  if (shape.layout === "gallery" && !across && spot >= 0) return line(shape, lane, spot, by);
  return shape.layout === "list" && across ? null : along(shape, place, by);
}

/** The rows from `a` to `b`, headers left out. */
function between(shape: ListShape, a: string, b: string): string[] {
  const from = shape.at.get(a);
  const to = shape.at.get(b);
  if (from === undefined || to === undefined) return [b];
  return shape.order.slice(Math.min(from, to), Math.max(from, to) + 1).filter((id) => shape.where.has(id));
}

/** Puts the keys on `id`; what is open beside goes with them. */
export function goTo(state: ListState, shape: ListShape, id: string): ListState {
  if (id === state.current) return state.run ? { ...state, run: null } : state;
  const peek = state.peek !== null && shape.where.has(id) ? id : state.peek;
  return { ...state, current: id, place: shape.at.get(id) ?? state.place, run: null, peek };
}

/** Picks a row, or lets go of it. */
export function pick(state: ListState, shape: ListShape, id: string): ListState {
  if (!shape.where.has(id)) return state;
  const picked = new Set(state.picked);
  if (!picked.delete(id)) picked.add(id);
  return { ...state, current: id, place: shape.at.get(id) ?? state.place, picked, run: { from: id, before: picked } };
}

/** Picks every row from where the run began (or the current row) to `id`. Going back takes rows out again. */
export function pickTo(state: ListState, shape: ListShape, id: string): ListState {
  const run = state.run && shape.at.has(state.run.from) ? state.run : { from: state.current ?? id, before: state.picked };
  const picked = new Set(run.before);
  for (const row of between(shape, run.from, id)) picked.add(row);
  const moved = goTo(state, shape, id);
  return { ...moved, picked, run };
}

/** Lets go of one thing: what is picked, then what is open beside, then the row. The same state when there is nothing left. */
export function letGo(state: ListState): ListState {
  if (state.picked.size > 0) return { ...state, picked: NONE, run: null };
  if (state.peek !== null) return { ...state, peek: null };
  return state.current === null ? state : { ...state, current: null, run: null };
}

/** The row that takes the place of one that left its group: the next one there, or the one before, or the header of a group left empty. */
function heir(shape: ListShape, was: ListShape, id: string): string | null {
  const [lane, place] = was.where.get(id) ?? [-1, 0];
  const old = was.lanes[lane];
  const now = old && (old.head === null ? 0 : shape.heads.get(old.head));
  if (!old || now === undefined || shape.lanes[now]?.folded !== false) return null;
  const stays = (row: string) => shape.where.get(row)?.[0] === now;
  return old.items.slice(place + 1).find(stays) ?? old.items.slice(0, place).findLast(stays) ?? (shape.lanes[now]!.items.length === 0 ? old.head : null);
}

/** The rows that stand in the list under another id now (their page was renamed or moved): the keys, the picks and the page beside go along. */
export function follow(state: ListState, shape: ListShape, wentTo: (id: string) => string | null): ListState {
  const now = (id: string) => {
    const to = shape.where.has(id) || shape.heads.has(id) ? null : wentTo(id);
    return to !== null && shape.where.has(to) ? to : id;
  };
  const current = state.current === null ? null : now(state.current);
  const peek = state.peek === null ? null : now(state.peek);
  const picked = [...state.picked].some((id) => now(id) !== id) ? new Set([...state.picked].map(now)) : state.picked;
  return current === state.current && peek === state.peek && picked === state.picked ? state : { ...state, current, peek, picked };
}

/** The rows have changed from `was`. The keys stay on their row; if it went (or into a folded group), they go to the one that took its place. Rows that are gone are no longer picked or open; `stays` names those that are only out of sight (in a tree, under a row that was folded), which stay picked. */
export function settle(state: ListState, shape: ListShape, was: ListShape, stays: (id: string) => boolean = () => false): ListState {
  let { current, place, picked, peek, run } = state;
  if (current !== null) {
    const now = shape.at.get(current);
    if (now !== undefined) place = now;
    else {
      const head = shape.lanes[shape.where.get(current)?.[0] ?? -1]?.head ?? null;
      const before = was.lanes[was.where.get(current)?.[0] ?? -1]?.head ?? null;
      // Its own group was folded over it: the header has the keys.
      const folded = head !== null && head === before ? head : null;
      const next = folded ?? heir(shape, was, current) ?? along(shape, Math.min(place, shape.order.length) - 1, 1) ?? along(shape, shape.order.length, -1);
      // The page beside goes along, as it does with a step.
      if (peek === current && next !== null && shape.where.has(next)) peek = next;
      current = next;
      place = next === null ? 0 : shape.at.get(next)!;
    }
  }
  const kept = (id: string) => shape.where.has(id) || stays(id);
  if (picked.size > 0 && ![...picked].every(kept)) picked = new Set([...picked].filter(kept));
  if (peek !== null && !shape.where.has(peek)) peek = current !== null && shape.where.has(current) ? current : null;
  if (run && !shape.at.has(run.from)) run = null;
  const same = current === state.current && place === state.place && picked === state.picked && peek === state.peek && run === state.run;
  return same ? state : { current, place, picked, peek, run };
}

/** What an action is for: every picked row in the list's order, or else the current one. */
export function subjects(state: ListState, shape: ListShape): string[] {
  if (state.picked.size > 0) return shape.lanes.flatMap((lane) => lane.items.filter((id) => state.picked.has(id)));
  return state.current !== null && shape.where.has(state.current) ? [state.current] : [];
}

/** What a list can do; keys for the rest are left alone. */
export interface Abilities {
  pick: boolean;
  peek: boolean;
  fold: boolean;
}

/** A command's outcome: the new state, a group to fold or open, or null when the key was not for the list. */
export interface Outcome {
  state: ListState;
  fold?: { id: string; folded: boolean };
}

/** The sideways arrows in a list. On a header they open its group, step in and fold it. On a row → opens it beside and ← closes that, and then goes to the header. */
function sideways(state: ListState, shape: ListShape, right: boolean, can: Abilities): Outcome | null {
  if (state.current === null) return null;
  const lane = shape.lanes[shape.heads.get(state.current) ?? -1];
  if (lane) {
    if (can.fold && lane.folded === right) return { state, fold: { id: lane.head!, folded: !right } };
    return right && !lane.folded && lane.items[0] !== undefined ? { state: goTo(state, shape, lane.items[0]) } : null;
  }
  if (right) return can.peek ? { state: state.peek === state.current ? state : { ...state, peek: state.current } } : null;
  if (can.peek && state.peek !== null) return { state: { ...state, peek: null } };
  const head = shape.lanes[shape.where.get(state.current)?.[0] ?? -1]?.head;
  return head ? { state: goTo(state, shape, head) } : null;
}

/** Runs the commands that only change the list itself. `open`, `new`, `filter`, `act` and `find` are the caller's. */
export function run(state: ListState, shape: ListShape, command: ListCommand, can: Abilities, page?: number): Outcome | null {
  const lane = shape.lanes[shape.heads.get(state.current ?? "") ?? -1];
  switch (command.type) {
    case "go": {
      if (shape.layout === "list" && (command.to === "left" || command.to === "right")) return sideways(state, shape, command.to === "right", can);
      const next = goFrom(shape, state.current, command.to, page);
      // At either end the key is still the list's, so the view behind does not scroll.
      return { state: next === null ? state : goTo(state, shape, next) };
    }
    case "extend": {
      if (!can.pick) return null;
      if (command.to === "left" || command.to === "right") if (shape.layout === "list") return null;
      const next = state.current === null ? goFrom(shape, null, command.to) : goFrom(shape, state.current, command.to, page);
      return { state: next === null ? state : pickTo(state, shape, next) };
    }
    case "pick":
      return can.pick && state.current !== null && !lane ? { state: pick(state, shape, state.current) } : null;
    case "pick-all":
      // What is in sight: an action must not reach rows inside a folded group that nobody sees. Those picked before stay.
      return can.pick ? { state: { ...state, picked: new Set([...state.picked, ...shape.order.filter((id) => shape.where.has(id))]), run: null } } : null;
    case "peek":
      if (lane) return can.fold ? { state, fold: { id: lane.head!, folded: !lane.folded } } : null;
      if (!can.peek || state.current === null) return null;
      return { state: { ...state, peek: state.peek === state.current ? null : state.current } };
    case "let-go": {
      const next = letGo(state);
      return next === state ? null : { state: next };
    }
    default:
      return null;
  }
}

/** The next row whose name starts with what was typed, from the current one on and round. */
export function findRow(shape: ListShape, current: string | null, typed: string, textOf: (id: string) => string): string | null {
  const rows = shape.order.filter((id) => shape.where.has(id));
  if (rows.length === 0 || typed === "") return null;
  // One letter again and again goes on to the next row with it.
  const same = [...typed].every((c) => c === typed[0]);
  const want = same ? typed[0]! : typed;
  const at = Math.max(0, rows.indexOf(current ?? ""));
  const from = same && current !== null ? at + 1 : at;
  for (let i = 0; i < rows.length; i++) {
    const id = rows[(from + i) % rows.length]!;
    if (textOf(id).trim().toLowerCase().startsWith(want)) return id;
  }
  return null;
}
