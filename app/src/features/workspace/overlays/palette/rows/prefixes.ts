// The signs that narrow the box when a query starts with one. Each mode says
// what it lists; a new one is a line in PREFIXES.

import { lineIcon } from "../../../../../ui/glyph";
import { tagPlace } from "../../../../tags/place";
import { useWorkspace } from "../../../store";
import { tagCounts } from "../../../tree";
import type { PaletteGroup, PaletteRow } from "../types";
import { commandRow, scoreCommands } from "./commands";
import type { PaletteInput } from "./input";
import { keepRows } from "./keep";
import { marksIn } from "./marks";
import { everythingRows } from "./more";

export interface PrefixMode {
  sign: string;
  /** The groups for what follows the sign. */
  groups(input: PaletteInput, rest: string): PaletteGroup[];
}

/** The tags that hold `wanted`: the ones that start with it, then the most used. */
export function tagRows({ notes }: Pick<PaletteInput, "notes">, wanted: string, limit: number): PaletteRow[] {
  const q = wanted.toLowerCase();
  const found = tagCounts(notes).filter((t) => t.tag.toLowerCase().includes(q));
  const starts = (tag: string) => Number(tag.toLowerCase().startsWith(q));
  return found
    .sort((a, b) => starts(b.tag) - starts(a.tag))
    .slice(0, limit)
    .map(({ tag, count }) => ({
      key: `tag:${tag}`,
      icon: lineIcon("hash"),
      label: `#${tag}`,
      marks: marksIn(`#${tag}`, wanted),
      detail: `${count} ${count === 1 ? "note" : "notes"}`,
      run: (how) => useWorkspace.getState().go(tagPlace(tag), how),
    }));
}

/** Every mode, by the sign it starts with. */
export const PREFIXES: readonly PrefixMode[] = [
  { sign: "+", groups: (input, rest) => [{ id: "keep", name: null, rows: keepRows(rest, input.keep) }] },
  { sign: ">", groups: (_input, rest) => [{ id: "commands", name: "Commands", rows: scoreCommands(rest).map((x) => commandRow(x.command, rest)) }] },
  {
    sign: "#",
    groups: (input, rest) => [
      { id: "tags", name: "Tags", rows: tagRows(input, rest, 12) },
      { id: "more", name: null, rows: rest ? everythingRows(input.query.trim()) : [] },
    ],
  },
];

/** The mode `query` is in, with what follows its sign. */
export function prefixOf(query: string): { mode: PrefixMode; rest: string } | null {
  const q = query.trim();
  const mode = PREFIXES.find((m) => q.startsWith(m.sign));
  return mode ? { mode, rest: q.slice(mode.sign.length).trim() } : null;
}
