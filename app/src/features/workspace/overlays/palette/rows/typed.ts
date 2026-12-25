// What the box lists for words: what is called just that, then every place to
// go, to-dos, PDFs, commands and settings, and last the text of the notes.

import { isDay } from "../../../../../lib/dates";
import { lineIcon } from "../../../../../ui/glyph";
import { useShell } from "../../../../../lib/store";
import { editorKeys } from "../../../../shortcuts/editor-keys";
import { EDITOR_SHORTCUTS } from "../../commands";
import { rankTitles, score } from "../../match";
import type { PaletteGroup, PaletteRow } from "../types";
import { commandRow, isNamed, isView, scoreCommands, type Scored } from "./commands";
import { noteItem, otherFiles, pdfItem, type FileItem } from "./files";
import type { PaletteInput } from "./input";
import { marksIn } from "./marks";
import { dayRow, moreRows } from "./more";
import { tagRows } from "./prefixes";
import { settingsRows } from "./settings";
import { slideRows } from "./slides";
import { taskRows } from "./tasks";
import { textRows } from "./text";
import { thingRows } from "./things";

/** How many of each kind stand under "Go to", and how many in all. */
const PAGES = 8;
const FILES = 4;
const VIEWS = 3;
const TAGS = 3;
const GO_TO = 10;
const NAMED = 4;
const SOURCES = 3;
const COMMANDS = 5;
const LOOSE = 3;
const SHORTCUTS = 2;
/** What a command must score to count as named by the query, not only touched by it. */
const STRONG = 60;
/** What the first letters of a name's words score. */
const INITIALS = 30;
/** Whether a command fits only by a typo or its search words: the notes that hold the word come before it. */
const isLoose = ({ s, command }: Scored, q: string) => s < 40 && score(command.label, q) < INITIALS;

interface Ranked {
  s: number;
  item: FileItem;
}

/** The files among `items` whose titles fit, the best first. */
const ranked = (items: readonly FileItem[], q: string): Ranked[] =>
  items
    .map((item) => ({ item, s: score(item.title, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.item.modified - a.item.modified);

/** The page editor's own keys, found by what they do; Enter shows the sheet of all keys. */
function shortcutRows(q: string): PaletteRow[] {
  if (q.length < 3) return [];
  return EDITOR_SHORTCUTS.flatMap((s) => s.rows)
    .filter(([, does]) => score(does, q) >= STRONG)
    .slice(0, SHORTCUTS)
    .map(([keys, does]) => ({ key: `keys:${keys}`, icon: lineIcon("keyboard"), label: does, marks: marksIn(does, q), hint: editorKeys(keys), run: () => useShell.getState().setShortcuts(true) }));
}

export function typedGroups(input: PaletteInput, q: string): PaletteGroup[] {
  const files: Ranked[] = [
    ...rankTitles(input.notes, q, PAGES, input.recent).map(({ note, s }) => ({ item: noteItem(input, note), s })),
    ...ranked(otherFiles(input), q).slice(0, FILES),
  ];
  const commands = scoreCommands(q);
  // Called just that: files, then the commands whose whole name was typed.
  const exact = files.filter((x) => x.s === 100).slice(0, NAMED);
  const named = commands.filter((x) => isNamed(x.command, q));
  const views = commands.filter((x) => isView(x.command) && !named.includes(x)).slice(0, VIEWS);
  const goTo = [
    ...files.filter((x) => !exact.includes(x)).map(({ s, item }) => ({ s, row: () => item.row() })),
    ...views.map(({ s, command }) => ({ s, row: () => commandRow(command, q) })),
  ]
    .sort((a, b) => b.s - a.s)
    .slice(0, GO_TO)
    .map((x) => x.row());
  const others = commands.filter((x) => !isView(x.command) && !named.includes(x));
  const loose = others.filter((x) => isLoose(x, q));
  const best = [...(isDay(q) ? [dayRow(q)] : []), ...exact.map((x) => x.item.row()), ...named.map((x) => commandRow(x.command, q))];
  const sources = ranked((input.sources ?? []).map((s) => pdfItem(input, s)), q).slice(0, SOURCES);
  const shown = new Set([...best, ...goTo].flatMap((r) => r.path ?? []));
  return [
    { id: "best", name: null, rows: best },
    { id: "go", name: "Go to", rows: [...goTo, ...tagRows(input, q, TAGS)] },
    { id: "tasks", name: "Tasks", rows: taskRows(input, q) },
    { id: "sources", name: "Sources", rows: sources.map((x) => x.item.row()) },
    { id: "commands", name: "Commands", rows: others.filter((x) => !loose.includes(x)).slice(0, COMMANDS).map((x) => commandRow(x.command, q)) },
    { id: "settings", name: "Settings", rows: settingsRows(q) },
    { id: "shortcuts", name: "Shortcuts", rows: shortcutRows(q) },
    { id: "text", name: "Text", rows: textRows(input, q, shown) },
    { id: "slides", name: "Slides", rows: slideRows(input.slides) },
    { id: "things", name: "On whiteboards and in diagrams", rows: thingRows(input.things ?? [], q) },
    { id: "loose", name: "Commands", rows: loose.slice(0, LOOSE).map((x) => commandRow(x.command, q)) },
    { id: "more", name: null, rows: moreRows(input, q) },
  ];
}
