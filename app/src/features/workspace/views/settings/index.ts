// The Settings index: the groups (places.ts) and every setting in them
// (entries.ts). The page, the navigation, the search and the palette all read
// this one list, so they stay in step: a row on the page names its entry by id
// and takes its label and explanation from it.

import { ENTRIES } from "./entries";
import { groupById, groupOf, GROUPS, PARTS, type GroupId, type PartId, type PartInfo } from "./places";
import { hasWords, wordsOf } from "./search";

export { groupById, groupOf, GROUPS, PARTS };
export type { GroupId, PartId };
export type { GroupInfo } from "./places";

/** One setting, or one complex block, in a group. */
export interface SettingEntry {
  /** `group.name`: what a row on the page names it by. */
  id: string;
  group: GroupId;
  label: string;
  /** What it does: a line under the name when short, else behind the row's ? icon. Searched too. */
  help?: string;
  /** More words that find it. */
  words?: string;
  /** The card on the group's page it sits in. */
  card: string;
  /** A complex component: search shows a line that jumps to it, not the block. */
  jump?: boolean;
  /** Only drawn in the desktop app, or only in the browser preview. */
  only?: "desktop" | "preview";
  /** Drawn only when something makes it relevant (a remote is set, an update
   * is possible): shown on the page, but search does not count it. */
  quiet?: boolean;
  /** Drawn, and found, only while this holds: the computer can do it. */
  when?: () => boolean;
}

export { ENTRIES };

const BY_ID = new Map<string, SettingEntry>(ENTRIES.map((e) => [e.id, e]));

export const entryById = (id: string): SettingEntry | undefined => BY_ID.get(id);

/** The entry ids drawn in one card of a group's page. */
export const cardIds = (group: GroupId, card: string): string[] => ENTRIES.filter((e) => e.group === group && e.card === card).map((e) => e.id);

/** Everything that is searched in an entry. */
function haystack(entry: SettingEntry): string {
  const group = groupById(entry.group);
  return [entry.label, entry.help, entry.words, group.title, entry.card].filter(Boolean).join(" ");
}

export interface Found {
  /** The entries that match. */
  ids: ReadonlySet<string>;
  /** How many match in each group (shortcut commands count in Keyboard shortcuts). */
  byGroup: ReadonlyMap<GroupId, number>;
  /** Settings and shortcut commands found. */
  total: number;
  /** The shortcut commands whose names the words find (command-search.ts); none when absent. */
  commands?: readonly string[];
}

/** Whether a search counts the entry: it is drawn in this app (desktop or
 * browser preview) and not only when something makes it relevant. */
export function isOffered(entry: SettingEntry, desktop: boolean): boolean {
  if (entry.quiet || entry.when?.() === false) return false;
  return entry.only === undefined || (entry.only === "desktop") === desktop;
}

/** The entries every word of `query` finds, for the desktop app or the browser preview. */
export function searchSettings(query: string, desktop: boolean): Found {
  const words = wordsOf(query);
  const ids = new Set<string>();
  const byGroup = new Map<GroupId, number>();
  for (const entry of ENTRIES) {
    if (!isOffered(entry, desktop) || !hasWords(words, haystack(entry))) continue;
    ids.add(entry.id);
    byGroup.set(entry.group, (byGroup.get(entry.group) ?? 0) + 1);
  }
  return { ids, byGroup, total: ids.size };
}

/** Where to open Settings: a group or a part of one, a row in it, words to search for. */
export interface SettingsTarget {
  group?: GroupId | PartId;
  /** An entry id: scrolled to and marked for a moment. */
  row?: string;
  /** Words to search for. */
  search?: string;
  /** Put the cursor in the search box. */
  focusSearch?: boolean;
}

const norm = (text: string) => text.trim().toLowerCase();

/** Whether a group or a part goes by `wanted`. */
const isCalled = (wanted: string, { title, aliases }: Pick<PartInfo, "title" | "aliases">) => norm(title) === wanted || Boolean(aliases?.some((a) => norm(a) === wanted));

/** A target from `settings/<group>` or `settings/<group>/<row>` (with or
 * without a `kasten:` in front), from a group's name, or from an entry id. */
export function settingsTarget(text: string): SettingsTarget | null {
  const path = text.trim().replace(/^kasten:/i, "");
  const parts = path.split("/").filter(Boolean);
  if (parts[0]?.toLowerCase() === "settings") parts.shift();
  const [first, second] = parts;
  if (!first) return null;
  // A setting keeps its id wherever its row stands, so a link to it lands on the row.
  const entry = entryById(second ?? "") ?? entryById(first);
  if (entry) return { group: entry.group, row: entry.id };
  const name = norm(first);
  if (groupOf(name)) return { group: name as GroupId | PartId };
  const found = GROUPS.find((g) => isCalled(name, g))?.id ?? (Object.keys(PARTS) as PartId[]).find((id) => isCalled(name, PARTS[id]));
  return found ? { group: found } : null;
}

/** The element id of a group's card, from its title. */
export function sectionId(title: string): string {
  return `settings-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

/** The element id of a row, from its entry id. */
export const rowDomId = (id: string): string => `setting-${id.replace(/[^a-z0-9]+/gi, "-")}`;
