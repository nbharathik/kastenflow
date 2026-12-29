// What the box lists before anything is typed: what suits the page in front,
// the pages left lately, the searches run lately, then commands.

import { lineIcon } from "../../../../../ui/glyph";
import { noteAt } from "../../../tree";
import { byModified } from "../../match";
import type { PaletteGroup, PaletteRow } from "../types";
import { commandRow, commandsHere, scoreCommands } from "./commands";
import { noteItem, otherFiles, pdfItem, type FileItem } from "./files";
import type { PaletteInput } from "./input";

const RECENT_SHOWN = 8;
const SEARCHES_SHOWN = 3;
const COMMANDS_SHOWN = 6;

/** The files left lately, the last one first, without the open one (so that Enter goes back to the one before); then those changed last. */
function recentRows(input: PaletteInput): PaletteRow[] {
  const { notes, recent, open, sources } = input;
  const others = otherFiles(input);
  const byPath = new Map([...others, ...(sources ?? []).map((s) => pdfItem(input, s))].map((f) => [f.path, f]));
  const opened = recent.flatMap((path): FileItem[] => {
    const other = byPath.get(path);
    if (other) return [other];
    const note = noteAt(notes, path);
    return note && note.kind !== "template" ? [noteItem(input, note)] : [];
  });
  const seen = new Set([...recent, ...(open ? [open] : [])]);
  const latest = byModified(notes)
    .slice(0, RECENT_SHOWN + seen.size)
    .map((n) => noteItem(input, n));
  const changedLast = [...latest, ...others].filter((f) => !seen.has(f.path)).sort((a, b) => b.modified - a.modified);
  return [...opened.filter((f) => f.path !== open), ...changedLast].slice(0, RECENT_SHOWN).map((f) => f.row());
}

export function emptyGroups(input: PaletteInput): PaletteGroup[] {
  const here = commandsHere(input);
  const { picked } = input;
  const again = (text: string): PaletteRow => ({ key: `again:${text}`, icon: lineIcon("search"), label: text, stay: true, fill: text, run: () => {} });
  return [
    { id: "picked", name: null, rows: picked ? [{ key: "picked", icon: lineIcon("search"), label: `Search for “${picked}”`, stay: true, fill: picked, run: () => {} }] : [] },
    { id: "here", name: "This page", rows: here.map((c) => commandRow(c)) },
    { id: "recent", name: "Recent", rows: recentRows(input) },
    { id: "searches", name: "Recent searches", rows: input.searches.slice(0, SEARCHES_SHOWN).map(again) },
    {
      id: "commands",
      name: "Commands",
      rows: scoreCommands("")
        .filter((x) => !here.includes(x.command))
        .slice(0, COMMANDS_SHOWN)
        .map((x) => commandRow(x.command)),
    },
  ];
}
