// Small pieces the stills are put together from.

import type { Block, Inline } from "@kastenflow/web-viewer/render";

import type { NoteMeta } from "../../../lib/vault/types";
import { lineIconName } from "../../../ui/glyph";
import { iconGlyph } from "../../pages/page/emoji";
import { titleOf } from "../../workspace/names";
import type { Still } from "../types";

export const words = (text: string): Inline[] => (text === "" ? [] : [{ type: "text", text }]);
export const line = (children: Inline[]): Block => ({ type: "paragraph", children });
export const said = (text: string): Block => line(words(text));
export const bold = (children: Inline[] | string): Inline => ({ type: "strong", children: typeof children === "string" ? words(children) : children });
export const quiet = (text: string): Inline => ({ type: "em", children: words(text) });

/** "1 slide", "1,204 slides". */
export const counted = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** "3 notes, 2 stickies and 1 picture". */
export const listed = (parts: readonly string[]): string => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** A note by its title: a link to it wherever the export has the page. */
export function noteLink(note: NoteMeta): Inline {
  const title = titleOf(note);
  // An icon drawn by the app has no letters to stand for it.
  // A note's icon may be a name ("bulb"); a line icon has no letter to stand for it.
  const glyph = iconGlyph(note.icon ?? "");
  const icon = glyph && !lineIconName(glyph) ? { icon: glyph } : {};
  return { type: "mention", target: { to: "note", path: note.path, title, ...icon }, label: title };
}

/** `parts` with `between` between them. */
export function joined(parts: readonly Inline[][], between: string): Inline[] {
  return parts.filter((part) => part.length > 0).flatMap((part, i) => (i === 0 ? part : [...words(between), ...part]));
}

export const bullets = (items: readonly Block[][]): Block => ({ type: "list", ordered: false, start: 1, loose: false, items: items.map((children) => ({ children })) });

/** `cells` side by side, `each` to a row; the last row keeps its empty places so that all are one width. */
export function rowsOf(cells: readonly Block[][], each: number): Block[] {
  const out: Block[] = [];
  for (let at = 0; at < cells.length; at += each) out.push({ type: "columns", widths: [], columns: Array.from({ length: each }, (_, i) => cells[at + i] ?? []) });
  return out;
}

/** What stands for a thing that is not in the vault (any more). */
export const missing = (what: string, name: string): Still => ({ title: name, description: `There is no ${what} called “${name}”.` });

export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);
export const fileNameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
/** A path's file name without its ending: what a file is called when nothing else says. */
export const stemOf = (path: string): string => fileNameOf(path).replace(/(\.drawio)?\.[a-z0-9]+$/i, "");
