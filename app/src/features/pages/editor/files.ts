// Where the editor keeps the files pasted or dropped into a page, and where
// it shows the pictures a page links to. The page view provides it; the
// editor alone (and its tests) keeps no files.

import type { Ctx } from "@milkdown/kit/ctx";
import { $ctx } from "@milkdown/kit/utils";

/** The way to a page's pictures that are on the web. Nothing here is called
 * before the person asks for a picture. */
export interface WebPictures {
  /** Gets the picture once and keeps nothing; rejects with a sentence to show. */
  fetch(address: string): Promise<File>;
  /** Keeps a fetched picture with the vault; resolves to its path there. */
  keep(picture: File): Promise<string>;
  /** The link from the page, where it is now, to the vault's file at `path`. */
  link(path: string): string;
  /** Says how it went. */
  tell(text: string, failed: boolean): void;
  /** Offers something in one line; returns how to take the offer away. */
  offer(text: string, label: string, run: () => void): () => void;
}

export interface FileProvider {
  /** Keeps `file` with the vault and resolves to the link to write into
   * the page, relative to it. Rejects, having said why, when it cannot. */
  save(file: File): Promise<string>;
  /** The URL the window loads the picture at `src`, a link as the page has
   * it, from. */
  url(src: string): string;
  /** The vault path of the file `src` names, as the page has it; null for the web and for what leaves the vault. */
  path?(src: string): string | null;
  /** How the page links to the vault file at `path`, relative to it. */
  link?(path: string): string;
  /** Takes the links to files that were kept after their page had been left
   * or loaded again (each a line of Markdown), to put them in the page. */
  late?(links: string[]): void;
  /** Without it, a picture on the web is only named. */
  web?: WebPictures;
}

export const fileProviderCtx = $ctx<FileProvider | null, "kastenFiles">(null, "kastenFiles");

/** The editor's file provider; null when it keeps no files. */
export function filesOf(ctx: Ctx): FileProvider | null {
  try {
    return ctx.get(fileProviderCtx.key);
  } catch {
    return null;
  }
}
