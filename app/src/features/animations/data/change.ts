// Changes to the inputs of an animation, one after another: each is made on the file as it is by then, with the picture of what it then
// shows, and is one entry in history that one Undo takes back.

import { type AnimationInput, readAnimation } from "@kasten-slides/animation/file";

import type { AnimationDoc } from "../../../lib/vault/animation-types";
import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { saveChange } from "../draw";

export interface Changed {
  before: AnimationDoc;
  after: AnimationDoc;
}

let last: Promise<unknown> = Promise.resolve();
/** Runs `work` after the changes asked for before it: two fields left quickly one after the other both count. */
export function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const mine = last.then(work, work);
  last = mine.catch(() => {
    // Said to whoever asked for it; the next one goes on.
  });
  return mine;
}

/** Changes the inputs of the animation at `path`; `edit` is given those it has by then. */
export const changeInputs = (client: VaultClient, path: string, edit: (inputs: AnimationInput[]) => AnimationInput[]): Promise<Changed> =>
  inOrder(async () => {
    const before = await client.animation(path);
    const inputs = edit(readAnimation(before.text).settings.inputs ?? []);
    return { before, after: await saveChange(client, before, { settings: { inputs } }) };
  });

/** Puts back everything the change made: the inputs, the still and what was found when it was drawn. */
export async function takeBackInputs(client: VaultClient, { before, after }: Changed): Promise<AnimationDoc> {
  const [was, now] = [readAnimation(before.text), readAnimation(after.text)];
  const settings = Object.fromEntries(Object.keys({ ...now.settings, ...was.settings }).map((key) => [key, was.settings[key] ?? null]));
  return client.editAnimation(before.path, { settings, ...(was.still !== now.still && { still: was.still }) }, after.hash);
}

/** Says what was done, with an Undo that is offered while nothing else changed the file. */
export function sayChanged(client: VaultClient, changed: Changed, words: string, onChanged: (doc: AnimationDoc) => void): void {
  const { before, after } = changed;
  onChanged(after);
  if (after.hash === before.hash) return;
  useWorkspace.getState().toast(words, {
    label: "Undo",
    run: async () => {
      onChanged(await inOrder(() => takeBackInputs(client, changed)));
      return true;
    },
    fits: async () => (await client.animation(after.path)).hash === after.hash,
  });
}
