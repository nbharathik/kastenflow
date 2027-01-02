// A change to one item or to several, with one notice and one Undo for all.
// What finishes an item is often more than one step in the vault (its status,
// then its place, then a card on a whiteboard). If one fails, the steps before
// it are taken back, so an item is either dealt with or in the Inbox as it was.
// Undo puts back exactly what was changed, and leaves alone an item that
// somebody changed since.

import type { NoteMeta } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import { placeInside, putBack, spotOf, type Spot } from "../workspace/placing";
import { useWorkspace } from "../workspace/store";
import { NoLongerFits } from "../workspace/take-back";
import { noteAt } from "../workspace/tree";
import type { Say } from "../workspace/undo";
import { insist, undoMany } from "../workspace/undo-many";
import { hidden, showAgain } from "./going";

/** One item that was dealt with, and its way back. */
export interface Taken {
  /** The item as it was. */
  note: NoteMeta;
  /** False or an error when it did not work; `NoLongerFits` when it was changed since. */
  back(say: Say): Promise<boolean>;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const notes = () => useWorkspace.getState().notes;

/** Runs something of the workspace that says itself why it failed, as an error; what it says although it worked (a link left behind) is passed on. */
async function sure<T>(run: (say: Say) => Promise<T | null>, quiet = false): Promise<T> {
  const said: string[] = [];
  const done = await run((text) => void said.push(text));
  if (done === null) throw new Error(said.at(-1) ?? "It did not work");
  if (!quiet) for (const text of said) useWorkspace.getState().toast(text);
  return done;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const seen = (n: NoteMeta) => [n.kind, n.project, n.parent, n.tags, n.props];

/** The steps that can be done to one item. Each throws when it fails. */
export class Change implements Taken {
  /** Where it is now. */
  path: string;
  private readonly spot: Spot | null;
  /** How the last step left it. */
  private left: NoteMeta;
  private card: { board: string; ids: string[] } | null = null;

  constructor(readonly note: NoteMeta) {
    this.path = note.path;
    this.left = note;
    this.spot = spotOf(notes(), note.path);
  }

  private get now(): NoteMeta {
    const note = noteAt(notes(), this.path);
    if (!note) throw new NoLongerFits(`“${titleOf(this.note)}” is no longer there`);
    return note;
  }

  private at(path: string): void {
    this.path = path;
    this.left = noteAt(notes(), path) ?? this.left;
  }

  async props(values: Record<string, unknown>): Promise<void> {
    const { client, noteChanged } = useWorkspace.getState();
    if (!client) throw new Error("No vault is open");
    noteChanged((await client.updateProps(this.path, values)).meta);
    this.at(this.path);
  }

  async tags(add: string[], remove: string[]): Promise<void> {
    const { client, noteChanged } = useWorkspace.getState();
    if (!client) throw new Error("No vault is open");
    noteChanged((await client.setTags(this.path, add, remove)).meta);
    this.at(this.path);
  }

  /** To a project, or with null to Pages. */
  async move(project: string | null): Promise<void> {
    this.at(await sure((say) => useWorkspace.getState().move(this.path, project, true, say)));
  }

  /** Into a page. */
  async nest(parent: string): Promise<void> {
    this.at((await sure((say) => placeInside(this.path, parent, say))).note.meta.path);
  }

  async kind(kind: "card" | "page"): Promise<void> {
    if (this.now.kind !== kind) this.at(await sure((say) => useWorkspace.getState().convert(this.path, kind, say), true));
  }

  async board(board: string): Promise<void> {
    const { client } = useWorkspace.getState();
    if (!client) throw new Error("No vault is open");
    const added = await client.addToBoard(board, [this.path], "grid");
    if (added.created.length > 0) this.card = { board, ids: added.created };
  }

  /** As it was. After a failure it can be called again, and goes on with what is left. */
  async back(say: Say): Promise<boolean> {
    if (!same(seen(this.now), seen(this.left))) throw new NoLongerFits(`“${titleOf(this.note)}” was changed since`);
    if (this.card) {
      await useWorkspace.getState().client!.boardApply(this.card.board, [{ kind: "remove", ids: this.card.ids }]);
      this.card = null;
    }
    const was = this.note;
    if (was.kind === "card" || was.kind === "page") await this.kind(was.kind);
    if (this.spot && !same(spotOf(notes(), this.path), this.spot)) {
      if (!(await putBack(this.path, this.spot, say))) return false;
      this.at(this.found());
    }
    // The tags first: they say which values a property may have. All of them, for their order.
    if (!same(this.now.tags, was.tags)) await this.tags(was.tags, this.now.tags);
    const { props } = this.now;
    const other = [...new Set([...Object.keys(was.props), ...Object.keys(props)])].filter((key) => !same(was.props[key], props[key]));
    if (other.length > 0) await this.props(Object.fromEntries(other.map((key) => [key, was.props[key] ?? null])));
    return true;
  }

  /** Its path once it was put back somewhere: by its id, or where it was. */
  private found(): string {
    const { id, path } = this.note;
    const list = notes();
    return (id ? list.find((n) => n.id === id)?.path : undefined) ?? (noteAt(list, path) ? path : this.path);
  }
}

/** Does `steps` to one item; if one fails, those before it are taken back. */
export async function change(note: NoteMeta, steps: (item: Change) => Promise<void>): Promise<Taken> {
  const item = new Change(note);
  try {
    await steps(item);
    return item;
  } catch (err) {
    try {
      await insist((say) => item.back(say));
    } catch (again) {
      throw new Error(`${message(err)}. It was left halfway: ${message(again)}`, { cause: again });
    }
    throw err;
  }
}

/** "“Kiln guide”", or "3 items". */
export const named = (items: readonly NoteMeta[]): string => (items.length === 1 ? `“${titleOf(items[0]!)}”` : `${items.length.toLocaleString()} items`);

/** Does `one` to each item, then says so once, with one Undo that brings every one of them back and shows it. True when at least one was done. */
export async function doAll(
  paths: readonly string[],
  one: (note: NoteMeta) => Promise<Taken>,
  words: (what: string) => string,
  say: Say = useWorkspace.getState().toast,
): Promise<boolean> {
  const taken: Taken[] = [];
  const failed: string[] = [];
  for (const path of paths) {
    const note = noteAt(notes(), path);
    if (!note) continue;
    try {
      taken.push(await one(note));
    } catch (err) {
      failed.push(`“${titleOf(note)}” is still in the Inbox. ${message(err)}`);
    }
  }
  const [why, ...more] = failed;
  if (why) useWorkspace.getState().toast(more.length > 0 ? `${why} (and ${more.length} more)` : why, "failed");
  if (taken.length === 0) return false;
  const items = taken.map((t) => t.note);
  const run = undoMany(taken, {
    name: (t) => titleOf(t.note),
    back: (t) => insist((heard) => t.back(heard)),
    did: "put back",
    gone: "was changed since",
  });
  say(words(named(items)), {
    label: "Undo",
    run: async (heard) => {
      const done = await hidden(items, () => Promise.resolve(run(heard)));
      const first = items.map((n) => backAt(n)).find((path) => path !== null);
      if (first) showAgain(first);
      return done;
    },
    again: (heard) => hidden(items, () => doAll(items.map((n) => n.path), one, words, heard)),
    fitsAgain: () => items.every((n) => noteAt(notes(), n.path) !== undefined),
  });
  return true;
}

/** Where an item is that was put back. */
function backAt(note: NoteMeta): string | null {
  return noteAt(notes(), note.path)?.path ?? (note.id ? (notes().find((n) => n.id === note.id)?.path ?? null) : null);
}
