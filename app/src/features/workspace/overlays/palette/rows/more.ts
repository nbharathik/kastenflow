// The rows after everything that was found: make a page of the words, search
// for them elsewhere, keep the search. And what search by meaning found.

import { isDay } from "../../../../../lib/dates";
import { lineIcon } from "../../../../../ui/glyph";
import { newCollectionFromQuery } from "../../../../collections/requests";
import { searchLibrary } from "../../../../library/request";
import { keyLabel, useKeys } from "../../../../shortcuts/store";
import { readable } from "../../../names";
import { useWorkspace } from "../../../store";
import { findByTitle } from "../../../tree";
import { openSettingsAt } from "../../../views/settings/jump";
import type { PaletteGroup, PaletteRow } from "../types";
import type { ByMeaning, PaletteInput } from "./input";

/** A query with a filter in it is no title for a page. */
const FILTER = /(?:^|\s)-?(?:tag|project|type|before|after|on|created|updated|under):/i;

export const everythingRows = (q: string): PaletteRow[] => [
  { key: "search", icon: lineIcon("search"), label: `Search everything for “${q}”`, hint: keyLabel(useKeys.getState().keymap, "search") || undefined, run: () => searchLibrary(q) },
  { key: "collection", icon: lineIcon("bookmark"), label: `Save “${q}” as a collection…`, run: () => newCollectionFromQuery(q) },
];

export const dayRow = (q: string): PaletteRow => ({ key: "day", icon: lineIcon("journal"), label: `Journal for ${q}`, run: (how) => void useWorkspace.getState().openJournal(q, how) });

export function moreRows({ notes, askMeaning }: PaletteInput, q: string): PaletteRow[] {
  const makes = !isDay(q) && !FILTER.test(q) && !findByTitle(notes, q);
  return [
    ...(makes ? [{ key: "create", icon: lineIcon("page-plus"), label: `New page “${q}”`, run: () => void useWorkspace.getState().create({ kind: "page", title: q }) }] : []),
    ...everythingRows(q),
    ...(askMeaning && q.length >= 3 ? [{ key: "meaning", icon: lineIcon("sparkle"), label: `Find notes about “${q}” by meaning`, stay: true, run: () => askMeaning(q) }] : []),
  ];
}

/** What a search by meaning shows, in place of everything else. */
export function meaningGroup({ query, found, error }: ByMeaning): PaletteGroup {
  const { openPath } = useWorkspace.getState();
  const only = (row: PaletteRow): PaletteGroup => ({ id: "meaning", name: null, rows: [row] });
  if (error) return only({ key: "meaning-error", icon: lineIcon("alert"), label: "Search by meaning did not work", detail: error, run: () => openSettingsAt({ group: "search" }) });
  if (!found) return only({ key: "meaning-wait", icon: lineIcon("sparkle"), label: `Finding notes about “${query}”…`, stay: true, run: () => {} });
  const rows = found.map((n): PaletteRow => ({
    key: `file:${n.path}`,
    icon: n.icon || lineIcon("page"),
    label: n.title,
    detail: `${Math.round(n.score * 100)}% alike${n.excerpt ? ` · ${readable(n.excerpt, true)}` : ""}`,
    path: n.path,
    run: (how) => openPath(n.path, how),
  }));
  return { id: "meaning", name: "By meaning", rows };
}
