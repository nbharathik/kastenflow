// Keeps an animation that was only in memory: as a file of the vault, and from there on a page or a slide. Each is said in a notice whose
// Undo takes back all of it.

import { readAnimation } from "@kasten-slides/animation/file";

import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { addToPage } from "./on-page";
import type { Made } from "./writer";

type Kept = Pick<Made, "settings" | "code" | "still">;

/** The files made here, each with how many places it was put in. The last Undo takes the file away, not one before it. */
const places = new Map<string, number>();

/** The file of `made`: the one at `path` when it still holds this program, else a new one. */
async function fileFor(client: VaultClient, made: Kept, path?: string): Promise<{ path: string; fresh: boolean }> {
  // A file that is gone, or was changed since, is not this animation any more: it gets a new one.
  const there = path ? await client.animation(path).catch(() => null) : null;
  if (path && there && readAnimation(there.text).code.trim() === made.code.trim()) {
    places.set(path, (places.get(path) ?? 1) + 1);
    return { path, fresh: false };
  }
  const doc = await client.createAnimation({ settings: made.settings, code: made.code, still: made.still });
  places.set(doc.path, 1);
  return { path: doc.path, fresh: true };
}

/** One place less; the file goes to the trash with the last one. */
async function letGo(client: VaultClient, path: string): Promise<void> {
  const left = (places.get(path) ?? 1) - 1;
  places.set(path, left);
  if (left <= 0) await client.trashAnimation(path);
}

function clientNow(): VaultClient {
  const { client } = useWorkspace.getState();
  if (!client) throw new Error("No vault is open");
  return client;
}

/** Makes the file, and `place`s it. When it cannot be placed, a file made for it goes to the trash again. */
async function keptAnd<T extends { takeOut(): Promise<void> }>(made: Kept, path: string | undefined, place: (client: VaultClient, path: string) => Promise<T>): Promise<{ path: string; placed: T; undo(): Promise<boolean> }> {
  const client = clientNow();
  const file = await fileFor(client, made, path);
  try {
    const placed = await place(client, file.path);
    return {
      path: file.path,
      placed,
      undo: async () => {
        await placed.takeOut();
        await letGo(client, file.path);
        return true;
      },
    };
  } catch (err) {
    // The reason it was not placed is what is said; a file that could not be put away stays in the vault, unused.
    await letGo(client, file.path).catch(() => {});
    throw err;
  }
}

/** Keeps it in the vault, in no page. */
export async function keepFile(made: Kept, path?: string): Promise<string> {
  const client = clientNow();
  const file = await fileFor(client, made, path);
  const { title } = made.settings;
  if (file.fresh) useWorkspace.getState().toast(`Kept “${title}”`, { label: "Undo", run: () => letGo(client, file.path).then(() => true) });
  else useWorkspace.getState().toast(`“${title}” is in the vault already`);
  return file.path;
}

/** Puts it on `page`, where `words` say. */
export async function keepOnPage(made: Kept, page: string, words: string, at: string | null, path?: string): Promise<string> {
  const { title } = made.settings;
  const { path: kept, placed, undo } = await keptAnd(made, path, (client, file) => addToPage(client, page, file, title, words, at));
  useWorkspace.getState().toast(`Added “${title}” ${placed.heading ? `under “${placed.heading}”` : `to “${placed.note.meta.title}”`}`, { label: "Undo", run: undo });
  return kept;
}

/** Puts it on a new slide at the end of `deck`. */
export async function keepOnSlide(made: Kept, deck: { path: string; title: string }, path?: string): Promise<string> {
  const { title, width = 960, height = 540 } = made.settings;
  // The slide engine loads with the first slide that is made.
  const { addToDeck } = await import("./on-slide");
  const { path: kept, undo } = await keptAnd(made, path, (client, file) => addToDeck(client, deck.path, { path: file, title, width, height }));
  useWorkspace.getState().toast(`Added “${title}” to the end of “${deck.title}”`, { label: "Undo", run: undo });
  return kept;
}
