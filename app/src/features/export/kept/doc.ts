// The tables as the page `docs/exports.md` shows them. `EXPORT_DOCS=write npx vitest run src/features/export/kept` writes them again.

import { DECK_KINDS, DECK_WAYS } from "./deck";
import { PAGE_KINDS, PAGE_WAYS, type Kept } from "./page";

const WORDS = { itself: "Yes", simpler: "Simpler", picture: "Picture", words: "In words", left: "Left out" } as const;

/** What a cell of the table says: "Simpler: a table of its rows". */
export function cellWords(kept: Kept): string {
  const [how, note] = typeof kept === "string" ? [kept, ""] : kept;
  return note ? `${WORDS[how]}: ${note}` : WORDS[how];
}

function table<W extends string>(first: string, ways: Readonly<Record<W, string>>, rows: readonly { label: string; ways: Readonly<Record<W, Kept>> }[]): string {
  const keys = Object.keys(ways) as W[];
  const line = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;
  return [line([first, ...keys.map((k) => ways[k])]), line([first, ...keys].map(() => "---")), ...rows.map((r) => line([r.label, ...keys.map((k) => cellWords(r.ways[k]))]))].join("\n");
}

export const pageTable = (): string => table("In a page", PAGE_WAYS, Object.values(PAGE_KINDS));
export const deckTable = (): string => table("On a slide", DECK_WAYS, Object.values(DECK_KINDS));

/** `text` with the tables between their marks written anew. Marks that are gone are an error, or the guide would go stale unseen. */
export function withTables(text: string): string {
  const put = (all: string, name: string, made: string): string => {
    const [open, close] = [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`];
    const [from, to] = [all.indexOf(open), all.indexOf(close)];
    if (from < 0 || to < from) throw new Error(`docs/exports.md has no place for the table of ${name}`);
    return `${all.slice(0, from + open.length)}\n\n${made}\n\n${all.slice(to)}`;
  };
  return put(put(text, "pages", pageTable()), "decks", deckTable());
}
