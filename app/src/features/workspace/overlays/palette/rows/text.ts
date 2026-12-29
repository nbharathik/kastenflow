// What the core found, last in the list: it answers a moment after a key, and
// what comes late may not push down a row that is about to be chosen.

import { plainMarks } from "../../../../../lib/plain-marks";
import { lineIcon } from "../../../../../ui/glyph";
import { iconOf, titleOf } from "../../../names";
import { openAt, searchedWords } from "../../../page/jump";
import { noteAt } from "../../../tree";
import type { PaletteRow } from "../types";
import { pageRow, placeOf } from "./files";
import type { PaletteInput } from "./input";
import { changed } from "./marks";

const SHOWN = 8;

/** Notes the core found that the rows above (`shown`, by path) do not have: those with every word, then those with most. */
export function textRows(input: PaletteInput, q: string, shown: ReadonlySet<string>): PaletteRow[] {
  const { found, foundFor, notes, now } = input;
  if (!found) return [];
  const meant = foundFor === q ? found.meant : null;
  const words = searchedWords(found.meant ?? foundFor);
  const fresh = found.hits.filter((h) => !shown.has(h.path));
  const rows = [...fresh.filter((h) => !h.near), ...fresh.filter((h) => h.near)].slice(0, SHOWN).map((hit): PaletteRow => {
    const note = noteAt(notes, hit.path);
    const label = note ? titleOf(note) : hit.title;
    const said = plainMarks(hit.snippet, hit.snippetMarks);
    return {
      // The key and the actions a page has above: a row that was chosen here stays chosen when its title comes to match.
      ...(note ? pageRow({ notes, now, query: "" }, note) : { key: `file:${hit.path}`, path: hit.path, icon: hit.icon ?? lineIcon("page") }),
      icon: note ? iconOf(note) : (hit.icon ?? lineIcon("page")),
      label,
      // A journal day shows its date, not the title the marks are for.
      marks: label === hit.title && hit.titleMarks.length > 0 ? hit.titleMarks : undefined,
      detail: said.text || (note && placeOf(note, notes)) || undefined,
      detailMarks: said.text ? said.marks : undefined,
      fact: note && changed(note.modified, now),
      run: (how) => openAt(hit.path, { find: words }, how),
    };
  });
  if (!meant) return rows;
  return [{ key: "meant", icon: lineIcon("search"), label: `Did you mean “${meant}”?`, stay: true, fill: meant, run: () => {} }, ...rows];
}
