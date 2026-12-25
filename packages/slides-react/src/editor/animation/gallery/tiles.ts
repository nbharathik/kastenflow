// What the gallery of animations holds: the ones of the vault, the ready examples, and the ones a page shows.

import type { AnimationTile, TileFile } from "@kasten-slides/animation/ui";

import { isAnimationPath } from "../../../animation/use.ts";
import type { AnimationEntry, AnimationHost } from "../../animation-host.ts";

/** An animation of the vault as a tile. Its `id` is its path. */
export const vaultTile = (animations: AnimationHost, entry: Pick<AnimationEntry, "path" | "title"> & Partial<AnimationEntry>): AnimationTile => ({
  id: entry.path,
  title: entry.title,
  about: entry.description ?? null,
  steps: entry.steps ?? 1,
  read: () => animations.open(entry.path),
});

/** The ready examples as tiles, and the text of each by its id. They are loaded with the first gallery. */
export async function examples(): Promise<{ tiles: AnimationTile[]; texts: Map<string, string> }> {
  const [{ GALLERY, titleOf }, { readAnimation }] = await Promise.all([import("@kasten-slides/animation/gallery"), import("@kasten-slides/animation/file")]);
  const tiles = GALLERY.map((item): AnimationTile => {
    const { settings } = readAnimation(item.text);
    const file: TileFile = { text: item.text, known: true };
    return { id: item.id, title: titleOf(item), about: [settings.description, item.group].filter(Boolean).join(" "), steps: settings.steps?.length ?? 1, read: () => Promise.resolve(file) };
  });
  return { tiles, texts: new Map(GALLERY.map((item) => [item.id, item.text])) };
}

/** The animations a page shows as pictures, each once, by their paths in the vault. */
export function animationsOfPage(markdown: string): { path: string; alt: string }[] {
  const found = new Map<string, string>();
  for (const [, alt = "", bracketed, plain] of markdown.matchAll(/!\[((?:\\.|[^\]\\])*)\]\(\s*(?:<([^>\n]+)>|([^\s)]+))/g)) {
    let address = (bracketed ?? plain ?? "").split(/[?#]/)[0] ?? "";
    try {
      address = decodeURIComponent(address);
    } catch {
      // A stray % is part of the name.
    }
    // A page in a folder names the file by the way to it; the vault's own path begins at assets/.
    const path = /^(?:\.{0,2}\/)*(assets\/.*)$/.exec(address)?.[1];
    if (path && isAnimationPath(path) && !found.has(path)) found.set(path, alt.split("|")[0]?.trim() ?? "");
  }
  return [...found].map(([path, alt]) => ({ path, alt }));
}

/** The tiles of the animations a page shows; one that is gone from the vault is left out where the vault says what it holds. */
export function pageTiles(animations: AnimationHost, markdown: string, held: readonly AnimationEntry[] | null): AnimationTile[] {
  return animationsOfPage(markdown).flatMap(({ path, alt }) => {
    const entry = held?.find((one) => one.path === path);
    if (held && !entry) return [];
    return [vaultTile(animations, entry ?? { path, title: alt || (path.split("/").pop() ?? path).replace(/\.animation\.svg$/i, "") })];
  });
}

export const EXAMPLES = "Ready to use";
export const MINE = "In your notes";
