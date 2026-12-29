// The changes of a batch made page by page, where the vault makes no commit of
// them: with its history off, and in the browser preview. A page that cannot be
// changed is left out and counted; each one made knows its own way back.

import type { BatchChange } from "../../lib/vault/batch-types";
import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { propOf } from "../panel/properties/values";
import { nestNote, putBack, spotOf } from "../workspace/placing";
import { useWorkspace } from "../workspace/store";
import { NoLongerFits } from "../workspace/take-back";
import { noteAt } from "../workspace/tree";
import { insist } from "../workspace/undo-many";

/** What was done, and how to take it back: an error when it did not work, `NoLongerFits` when the page changed since. */
export interface Made {
  path: string;
  back?: () => Promise<unknown>;
  /** What a whiteboard answers that was given pages. */
  added?: { nodes: unknown[]; created: unknown[] };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const now = (path: string) => noteAt(useWorkspace.getState().notes, path);
const gone = (path: string): never => {
  throw new NoLongerFits(`${path} changed since`);
};

/** Sets values on a page; back to what they were while it still has them. */
async function setProps(client: VaultClient, note: NoteMeta | undefined, path: string, props: Record<string, unknown>): Promise<Made> {
  const keys = Object.keys(props);
  const before = Object.fromEntries(keys.map((key) => [key, propOf(note?.props ?? {}, key) ?? null]));
  const { meta } = await client.updateProps(path, props);
  const after = keys.map((key) => propOf(meta.props, key));
  return {
    path,
    back: async () => {
      const at = now(path);
      if (!at || !same(keys.map((key) => propOf(at.props, key)), after)) return gone(path);
      await client.updateProps(path, before);
    },
  };
}

async function setTags(client: VaultClient, path: string, add: string[], remove: string[]): Promise<Made> {
  await client.setTags(path, add, remove);
  return {
    path,
    back: async () => {
      const has = new Set(now(path)?.tags.map((tag) => tag.toLowerCase()));
      if (!now(path) || add.some((tag) => !has.has(tag.toLowerCase())) || remove.some((tag) => has.has(tag.toLowerCase()))) return gone(path);
      await client.setTags(path, remove, add);
    },
  };
}

/** Moves or nests a page; back to where it sat while it is still where it was put. */
async function place(path: string, put: () => Promise<string | null | undefined>): Promise<Made> {
  const spot = spotOf(useWorkspace.getState().notes, path);
  const to = await put();
  if (!to) throw new Error("It could not be moved");
  const left = spotOf(useWorkspace.getState().notes, to);
  return {
    path,
    back:
      spot && left
        ? async () => {
            if (!same(spotOf(useWorkspace.getState().notes, to), left)) return gone(to);
            await insist((say) => putBack(to, spot, say));
          }
        : undefined,
  };
}

/** Puts pages on a whiteboard; back takes off the cards it added. */
async function putOnBoard(client: VaultClient, board: string, notes: string[]): Promise<Made> {
  const added = await client.addToBoard(board, notes, "grid");
  return { path: board, added, back: added.created.length ? () => client.boardApply(board, [{ kind: "remove", ids: added.created }]) : undefined };
}

/** Makes one change of a batch by itself. */
export async function makeOne(client: VaultClient, change: BatchChange): Promise<Made> {
  const path = change.path as string;
  switch (change.kind) {
    case "update_props":
      return setProps(client, now(path), path, change.props as Record<string, unknown>);
    case "tags":
      return setTags(client, path, change.add as string[], change.remove as string[]);
    case "move":
      return place(path, () => useWorkspace.getState().move(path, change.project as string | null, true));
    case "set_parent":
      return place(path, async () => (await nestNote(path, change.parent as string | null, false))?.meta.path);
    case "add_to_board":
      return putOnBoard(client, change.board as string, change.notes as string[]);
    default:
      throw new Error("This needs the vault's history. Turn it on in Settings first");
  }
}
