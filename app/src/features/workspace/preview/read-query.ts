// What a search asks for in the preview: its words, and the filters among
// them (`tag:`, `project:`, `type:` and the days), as the core reads them.

import { dayOf } from "../../../lib/dates";
import { inSpan } from "../../../lib/day-words";
import type { NoteMeta } from "../../../lib/vault/types";
import { spanOfValue } from "../../library/date-filter";

/** Text to compare: lower case, without accents, each letter still where it was. */
export const fold = (text: string): string => text.replace(/[\u0080-\uffff]/g, (c) => c.normalize("NFD")[0]!).toLowerCase();

/** The day a note was last changed, as the core reads it. */
const changedOn = (note: NoteMeta): string => dayOf(note.updated) ?? dayOf(note.created) ?? dayOf(note.modified)!;

export interface Asked {
  words: string[];
  /** Whether a note passes the filters. */
  fits(note: NoteMeta): boolean;
  /** Whether it asks for more than words. */
  filtered: boolean;
}

/** Takes the filters the preview knows out of a query. */
export function readQuery(query: string): Asked {
  const tests: ((note: NoteMeta) => boolean)[] = [];
  const words: string[] = [];
  for (const [all, phrase, key, quoted, plain, word] of query.matchAll(/"([^"]*)"?|(\w+:|#)(?:"([^"]*)"|(\S*))|(\S+)/g)) {
    const value = fold(quoted ?? plain ?? "");
    const kind = key?.replace(":", "").toLowerCase();
    if (phrase !== undefined) words.push(fold(phrase.trim()));
    else if (word !== undefined) words.push(fold(word.replace(/"/g, "")));
    else if (!value) continue;
    else if (kind === "#" || kind === "tag") tests.push((n) => n.tags.some((t) => fold(t) === value));
    else if (kind === "project") tests.push((n) => fold(n.project ?? "") === value);
    else if (kind === "type") tests.push((n) => n.kind === value);
    else if (kind === "after") tests.push((n) => changedOn(n) > value);
    else if (kind === "before") tests.push((n) => changedOn(n) < value);
    else if (kind === "updated" || kind === "created" || kind === "on") {
      const span = spanOfValue(value);
      const within = (day: string | null) => day !== null && span !== null && inSpan(day, span);
      if (!span) words.push(fold(all));
      else tests.push((n) => (kind !== "created" && within(changedOn(n))) || (kind !== "updated" && within(dayOf(n.created))));
    } else words.push(fold(all));
  }
  return { words: words.filter(Boolean), fits: (note) => tests.every((test) => test(note)), filtered: tests.length > 0 };
}
