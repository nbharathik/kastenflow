// What can be done to an item that stays in the Inbox: a reading state, a
// collection. Each goes through the core's ops by way of the vault client
// (`updateProps`, `setTags`) and says what it did in a notice whose Undo takes
// exactly that back. An item's source address and the day it was caught are
// never touched. What finishes an item is in finishing.ts.

import type { Collection } from "../../lib/vault/collection-types";
import type { NoteMeta } from "../../lib/vault/types";
import { addTag, announce } from "../library/bulk";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { joinTags } from "./join";
import type { Reading } from "./queue";
import { still, undoValues, type Say, type UndoAction } from "../workspace/undo";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** A notice with an Undo. */
function offerUndo(text: string, action: UndoAction): void {
  useWorkspace.getState().toast(text, { label: "Undo", ...action });
}

/** Sets properties on a note (null removes one) and takes the page into the list; null when the core refused, which the window has said. */
export async function setProps(path: string, props: Record<string, unknown>, say: Say = useWorkspace.getState().toast): Promise<NoteMeta | null> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return null;
  try {
    const saved = await client.updateProps(path, props);
    noteChanged(saved.meta);
    return saved.meta;
  } catch (err) {
    say(message(err), "failed");
    return null;
  }
}

/** Tags one card, with Undo in the notice to take the tag off again. */
export async function tagCard(path: string, tag: string): Promise<void> {
  const { client, noteChanged, toast } = useWorkspace.getState();
  if (!client) return;
  const change = async (add: string[], remove: string[]) => {
    const { meta } = await client.setTags(path, add, remove);
    noteChanged(meta);
    return meta;
  };
  try {
    const saved = await change([tag], []);
    toast(`Tagged #${tag}`, { label: "Undo", run: () => change([], [tag]), fits: () => still(saved, (n) => n.tags), again: () => change([tag], []) });
  } catch (err) {
    toast(message(err), "failed");
  }
}

/** Tags the items, one or several; they stay in the Inbox. */
export async function tagItems(paths: readonly string[], tag: string): Promise<void> {
  if (paths.length === 1) return tagCard(paths[0]!, tag);
  const ws = useWorkspace.getState();
  if (!ws.client) return;
  const nowhere = async () => null;
  announce(await addTag({ client: ws.client, notes: () => useWorkspace.getState().notes, noteChanged: ws.noteChanged, refresh: ws.refresh, move: nowhere, trash: nowhere, noun: "item" }, [...paths], tag), ws.toast);
}

/** Sets the card's reading state (null clears it), independent of where it is filed. */
export async function setReading(card: NoteMeta, state: Reading | null): Promise<boolean> {
  const was = card.props.reading ?? null;
  const saved = await setProps(card.path, { reading: state });
  if (!saved) return false;
  const text = state ? `“${titleOf(card)}” is marked ${state}` : `Cleared the reading state of “${titleOf(card)}”`;
  offerUndo(text, undoValues(saved, { reading: was }, (values, say) => setProps(card.path, values, say)));
  return true;
}

/** Adds the card to a collection that is only tags, by giving it those tags. */
export async function joinCollection(card: NoteMeta, collection: Pick<Collection, "name" | "query" | "when" | "filter" | "problem" | "readOnly">): Promise<boolean> {
  const { client, noteChanged, toast } = useWorkspace.getState();
  const tags = joinTags(collection);
  if (!client || !tags) return false;
  const missing = tags.filter((tag) => !card.tags.some((have) => have.toLowerCase() === tag.toLowerCase()));
  if (missing.length === 0) {
    toast(`“${titleOf(card)}” is in “${collection.name}” already`);
    return true;
  }
  let saved: NoteMeta;
  try {
    saved = (await client.setTags(card.path, missing, [])).meta;
    noteChanged(saved);
  } catch (err) {
    toast(message(err), "failed");
    return false;
  }
  const given = missing.map((t) => `#${t}`).join(" ");
  offerUndo(`Added “${titleOf(card)}” to “${collection.name}” (tagged ${given})`, {
    run: async () => {
      noteChanged((await client.setTags(card.path, [], missing)).meta);
      return true;
    },
    fits: () => still(saved, (n) => n.tags),
    again: () => joinCollection(card, collection),
  });
  return true;
}
