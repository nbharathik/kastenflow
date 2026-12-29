// Settings in the box: the groups by their names, and single settings by
// their names and by the words that find them in Settings. A setting never
// comes before a page or a command of the same name: its group stands after
// theirs, so "trash" is Go to Trash and not how many notes an agent may trash.

import { inTauri } from "../../../../../lib/api";
import { lineIcon } from "../../../../../ui/glyph";
import { ENTRIES, groupById, type GroupId, groupOf, GROUPS, isOffered, type PartId, PARTS } from "../../../views/settings/index";
import { openSettingsAt } from "../../../views/settings/jump";
import { hasWords, wordsOf } from "../../../views/settings/search";
import { score } from "../../match";
import type { PaletteRow } from "../types";
import { marksIn } from "./marks";

/** The groups of Settings, and the parts of one that go by a name of their own, such as Templates in Pages. */
const PLACES: { id: GroupId | PartId; title: string }[] = [
  ...GROUPS,
  ...(Object.keys(PARTS) as PartId[]).filter((id) => !groupById(PARTS[id].group).title.startsWith(PARTS[id].title)).map((id) => ({ id, title: PARTS[id].title })),
];

const GROUPS_SHOWN = 3;
const SHOWN = 6;
/** What a setting found by its other words counts: less than any name. */
const BY_WORDS = 10;

/** Settings that `query` names; it may start with "settings". */
export function settingsRows(query: string): PaletteRow[] {
  const wanted = query.replace(/^settings?\b[\s:]*/i, "").trim();
  if (wanted.length < 2) return [];
  const words = wordsOf(wanted);
  const groups = PLACES.map((place) => ({ place, s: score(place.title, wanted) }))
    .filter((x) => x.s >= 40)
    .sort((a, b) => b.s - a.s)
    .slice(0, GROUPS_SHOWN);
  const named = new Set(groups.map((x) => groupOf(x.place.id)));
  const desktop = inTauri();
  const single = ENTRIES.filter((e) => isOffered(e, desktop))
    .map((entry) => {
      const s = score(entry.label, wanted);
      return { entry, s: s >= 40 ? s : wanted.length > 2 && hasWords(words, `${entry.label} ${entry.words ?? ""}`) ? BY_WORDS : 0 };
    })
    // A group that is named holds its settings: only one named as clearly stands beside it.
    .filter((x) => x.s > 0 && (x.s >= 60 || !named.has(x.entry.group)))
    .sort((a, b) => b.s - a.s)
    .slice(0, SHOWN - groups.length);
  return [
    ...groups.map(
      ({ place }): PaletteRow => ({
        key: `settings:${place.title}`,
        icon: lineIcon("settings"),
        label: `Settings: ${place.title}`,
        marks: marksIn(`Settings: ${place.title}`, wanted),
        run: () => openSettingsAt({ group: place.id }),
      }),
    ),
    ...single.map(
      ({ entry }): PaletteRow => ({
        key: `setting:${entry.id}`,
        icon: lineIcon("settings"),
        label: entry.label,
        marks: marksIn(entry.label, wanted),
        detail: groupById(entry.group).title,
        run: () => openSettingsAt({ group: entry.group, row: entry.id }),
      }),
    ),
  ];
}
