// "May belong here": which of the pages alike are offered under a page. The
// core finds them by the telling words they share (index/related.rs); here
// goes what is linked by now, filed around the page, or turned down before.

import type { NoteMeta, RelatedNote } from "../../lib/vault/types";
import { linksOut } from "../panel/links/links-out";
import { placeOf } from "../workspace/links";

/** Pages offered at most. */
export const MOST = 3;
/** Pages asked for, so that some are left when the linked ones are taken out. */
export const ASKED = 12;
/** Telling words a page must share to be offered: with fewer it is often chance. */
const MIN_SHARED = 3;

/** The page has been open this long before anything is looked up. */
export const OPEN_MS = 2_000;
/** Nothing comes, goes or changes this long after a key. */
export const QUIET_MS = 5_000;
/** The pages alike are read again at most this often, however much changes. */
export const AGAIN_MS = 30_000;

export interface Offer {
  note: NoteMeta;
  /** The telling words both use. */
  shared: string[];
}

/** Kinds of page the line stands under. A journal day, a project's home, a template and a chat have none. */
const UNDER = new Set(["page", "card", "highlight"]);
/** Kinds that are not offered: a day holds a bit of everything, and nobody files a chat. */
const NOT_OFFERED = new Set(["journal", "template", "chat"]);

/** Whether the line has a place under this page. */
export const standsUnder = (note: Pick<NoteMeta, "kind" | "path">): boolean => UNDER.has(note.kind) && !note.path.startsWith("templates/");

/** What a page is remembered by: its id, which stays when it moves, else its path. */
const nameOf = (note: Pick<NoteMeta, "id" | "path">): string => note.id || note.path;

/** Two pages as one name, the same from either side. */
export const pairOf = (a: Pick<NoteMeta, "id" | "path">, b: Pick<NoteMeta, "id" | "path">): string => [nameOf(a), nameOf(b)].sort().join("\n");

/** Whether one is the other's parent, or the home of the project the other is in. */
const around = (a: NoteMeta, b: NoteMeta): boolean =>
  Boolean((a.id && b.parent === a.id) || (b.id && a.parent === b.id)) || (a.project !== null && a.project === b.project && (a.kind === "project" || b.kind === "project"));

/** The pages to offer under `page`, whose text is `body` now. */
export function offers(page: NoteMeta, body: string, alike: readonly RelatedNote[], notes: readonly NoteMeta[], turnedDown: ReadonlySet<string>): Offer[] {
  if (!standsUnder(page) || !body.trim()) return [];
  const near = alike.filter((one) => !one.linked && one.shared.length >= MIN_SHARED && one.path !== page.path);
  if (near.length === 0) return [];
  const linked = linkedIn(body, notes, page);
  const byPath = new Map(notes.map((note) => [note.path, note]));
  const out: Offer[] = [];
  for (const { path, shared } of near) {
    const note = byPath.get(path);
    if (!note || NOT_OFFERED.has(note.kind) || linked.has(path) || around(page, note) || turnedDown.has(pairOf(page, note))) continue;
    out.push({ note, shared });
    if (out.length === MOST) break;
  }
  return out;
}

/** The paths of the pages a text links to. */
export const linkedIn = (body: string, notes: readonly NoteMeta[], page: NoteMeta): Set<string> =>
  new Set(linksOut(body, notes, placeOf(page)).flatMap((link) => (link.kind === "page" ? [link.note.path] : [])));

/** Whether two lists offer the same, so that nothing is drawn again. */
export const sameOffers = (a: readonly Offer[], b: readonly Offer[]): boolean =>
  a.length === b.length && a.every((one, i) => one.note === b[i]!.note && one.shared.join() === b[i]!.shared.join());

/** `alpha, beta and gamma`. */
export const listed = (words: readonly string[]): string => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** `body` without the last line that is `line`, and without the heading over it when `heading` was made for it and
 * nothing else stands under it. Null when the line is not there. */
export function withoutLine(body: string, line: string, heading: string | null): string | null {
  const lines = body.split("\n");
  const bare = (i: number) => lines[i]!.trimEnd();
  const at = lines.findLastIndex((_, i) => bare(i) === line);
  if (at < 0) return null;
  lines.splice(at, 1);
  if (heading !== null) {
    let top = at - 1;
    while (top >= 0 && bare(top) === "") top--;
    let next = at;
    while (next < lines.length && bare(next) === "") next++;
    // Empty to the end of the page or to the next heading.
    if (top >= 0 && bare(top) === heading && (next === lines.length || /^#{1,6}\s/.test(lines[next]!))) {
      // The blank line that was put before it goes with it.
      if (top > 0 && bare(top - 1) === "" && next === lines.length) top--;
      lines.splice(top, next - top, ...(next === lines.length ? [""] : []));
    }
  }
  return lines.join("\n");
}
