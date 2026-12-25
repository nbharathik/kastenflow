// The next fixed day of each project: from the pages the calendar shows on a
// day, never from to-dos, nor from the project page, whose day is the deadline.
// And the proposals that wait in each. Pure.

import type { NoteMeta, Proposal, TagSchema } from "../../../../lib/vault/types";
import { dateItems, dateRanges } from "../../../calendar/dates";
import { TASK_TAG } from "../../tasks/model";
import { folderOf, type FixedDay } from "./item";

const fits = (note: NoteMeta) => note.project !== null && note.kind !== "project" && note.kind !== "template" && !note.tags.some((t) => t.toLowerCase() === TASK_TAG);

export function fixedDays(notes: readonly NoteMeta[], schemas: readonly TagSchema[], today: string): Map<string, FixedDay> {
  const next = new Map<string, FixedDay>();
  const see = (note: NoteMeta, day: string) => {
    if (day < today || !fits(note)) return;
    const was = next.get(note.project!);
    if (!was || day < was.day) next.set(note.project!, { title: note.title.trim() || "Untitled", day, path: note.path });
  };
  for (const item of dateItems(notes, schemas)) see(item.note, item.day);
  for (const range of dateRanges(notes, schemas)) see(range.note, range.start);
  return next;
}

export function proposalsIn(proposals: readonly Proposal[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const { target } of proposals) {
    const folder = target && folderOf(target.path);
    if (folder) out.set(folder, (out.get(folder) ?? 0) + 1);
  }
  return out;
}
