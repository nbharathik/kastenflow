// What the panels of the bar for picked pages offer: the vault's tags, its
// projects, its pages.

import type { NoteMeta } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import type { PickerOption } from "../../library/Picker";
import { tagSwatch } from "../../library/parts";
import { iconOf, titleOf } from "../../workspace/names";
import { isArchived } from "../../workspace/project-order";
import { projects } from "../../workspace/tree";

/** The key of "Pages", for the top. */
const PAGES = "";

export interface TagUse {
  label: string;
  count: number;
}

/** The tags of these notes with how many have each, most used first. */
export function tagsOf(notes: readonly NoteMeta[]): TagUse[] {
  const counts = new Map<string, TagUse>();
  for (const note of notes) {
    for (const tag of note.tags) {
      const known = counts.get(tag.toLowerCase());
      if (known) known.count++;
      else counts.set(tag.toLowerCase(), { label: tag, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

const dot = (colors: Readonly<Record<string, string>> | undefined, tag: string) => (
  <span className="block size-2 rounded-full" style={{ background: tagSwatch(colors?.[tag.toLowerCase()])?.fg ?? "var(--notion-gray)" }} />
);

/** In front of a tag's key when picking it takes the tag off. */
export const OFF = "-";
export const ON = "+";

/** What T offers: tags only some of them have, to give to the rest; those they have, to take off; then all others. */
export function tagOptions(notes: readonly NoteMeta[], rows: readonly NoteMeta[], colors?: Readonly<Record<string, string>>): PickerOption[] {
  const had = tagsOf(rows);
  const has = new Set(had.map((t) => t.label.toLowerCase()));
  const add = ({ label }: TagUse, detail: string): PickerOption => ({ key: ON + label, label: `#${label}`, detail, icon: dot(colors, label) });
  return [
    ...had.filter((t) => t.count < rows.length).map((t) => add(t, `${t.count} of ${rows.length} have it`)),
    ...untagOptions(rows),
    ...tagsOf(notes)
      .filter((t) => !has.has(t.label.toLowerCase()))
      .map((t) => add(t, t.count.toLocaleString())),
  ];
}

/** The tags they have, to take off. */
export const untagOptions = (rows: readonly NoteMeta[]): PickerOption[] =>
  tagsOf(rows).map(({ label, count }) => ({ key: OFF + label, label: `Take off #${label}`, detail: `${count} of ${rows.length}`, icon: lineIcon("remove") }));

/** Where the pages at `chosen` can go: to the top of Pages, into a project, or inside another page, which is one from then on. Each by its path. */
export function placeOptions(notes: readonly NoteMeta[], chosen: readonly string[]): PickerOption[] {
  const all = projects(notes);
  const names = new Map(all.map((p) => [p.project, titleOf(p)]));
  const picked = new Set(chosen);
  const option = (note: NoteMeta, detail: string | undefined): PickerOption => ({ key: note.path, label: titleOf(note), icon: iconOf(note), detail });
  return [
    { key: PAGES, label: "Pages", detail: "At the top, in no other page", icon: lineIcon("page") },
    ...all.filter((p) => !isArchived(p) && !picked.has(p.path)).map((p) => option(p, "Project")),
    ...notes
      .filter((n) => n.kind === "page" && !picked.has(n.path))
      .map((n) => option(n, n.project ? (names.get(n.project) ?? n.project) : undefined))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];
}
