// The commands as rows: those that fit what is open, how well each fits what
// was typed, and the few that suit the page in front.

import { lineIcon } from "../../../../../ui/glyph";
import type { IconName } from "../../../../../ui/icons";
import { keyLabel, useKeys } from "../../../../shortcuts/store";
import { openSettingsAt } from "../../../views/settings/jump";
import { allCommands, type Command } from "../../commands";
import { score, scoreLower } from "../../match";
import { fitsHere } from "../../needs";
import type { PaletteRow } from "../types";
import type { PaletteInput } from "./input";
import { marksIn } from "./marks";

export interface Scored {
  command: Command;
  s: number;
}

/** The commands that go to a view, with the icon the view has. They stand with the pages, not with what does something. */
const VIEWS: Record<string, IconName> = {
  home: "home", inbox: "inbox", captures: "inbox", journal: "journal", "journal-page": "journal", projects: "project", library: "library", tasks: "tasks", calendar: "calendar", tags: "tag",
  collections: "bookmark", boards: "board", slides: "present", diagrams: "diagram", highlights: "highlight", references: "book", graph: "graph", chat: "chat", history: "history", review: "review", trash: "trash",
};

export const isView = (command: Command): boolean => Object.hasOwn(VIEWS, command.id);

/** A command's name to compare: "Add a paper…" is also "add a paper". */
const plainName = (label: string) => label.toLowerCase().replace(/…$/, "").trim();
/** A view's own name: "Go to Tasks" is Tasks. */
const viewName = (label: string) => label.replace(/^(?:go to|open) /i, "");

/** Whether `query` is the command's whole name, or the other one it goes by; for a view, "tasks" is as good as "go to tasks". */
export function isNamed(command: Command, query: string): boolean {
  const q = plainName(query);
  return plainName(command.label) === q || command.also?.name.toLowerCase() === q || (isView(command) && plainName(viewName(command.label)) === q);
}

/** How well the command's other name fits. */
const byAlso = (command: Command, q: string): number => (command.also ? score(command.also.name, q) : 0);

/** The commands that can do something here and fit `query`, the best first; all of them for an empty one. */
export function scoreCommands(query: string): Scored[] {
  const q = query.trim().toLowerCase();
  return allCommands()
    .filter(fitsHere)
    .map((command) => ({
      command,
      s: Math.max(score(command.label, q), byAlso(command, q), isView(command) ? score(viewName(command.label), q) : 0, command.words ? scoreLower(command.words.toLowerCase(), q, false) / 2 : 0),
    }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
}

export function commandRow(command: Command, query = ""): PaletteRow {
  return {
    key: `cmd:${command.id}`,
    icon: lineIcon(VIEWS[command.id] ?? "chevron"),
    label: command.label,
    // Found by the name it has no more, or not here: its row says why it is the one.
    detail: query && byAlso(command, query) > score(command.label, query) ? command.also!.says : undefined,
    marks: marksIn(command.label, query),
    hint: keyLabel(useKeys.getState().keymap, command.id) || undefined,
    // The row of this command in Settings, Keyboard shortcuts (command-search.ts names it so).
    actions: () => [{ id: "key", label: "Change its key…", icon: lineIcon("keyboard"), run: () => openSettingsAt({ group: "shortcuts", row: `shortcuts.key.${command.id}` }) }],
    run: () => command.run(),
  };
}

/** What suits the page in front, the most useful first, by what it is. */
const HERE: Record<string, string[]> = {
  page: ["sections-deck", "move", "duplicate", "page-history", "ask-page", "copy-link"],
  project: ["project-overview", "sections-deck", "page-history", "export-project", "ask-page"],
  journal: ["prev-day", "next-day", "sections-deck", "page-history", "ask-page"],
  board: ["board-present", "board-focus", "board-outline", "open-right"],
  file: ["open-right"],
};
const HERE_SHOWN = 5;

/** Up to five commands for what is open. */
export function commandsHere({ here, open }: Pick<PaletteInput, "here" | "open">): Command[] {
  if (!open) return [];
  const ids = here ? (HERE[here.kind] ?? HERE.page!) : open.endsWith(".canvas") ? HERE.board! : /\.(?:deck|drawio|pdf)$/i.test(open) ? HERE.file! : [];
  if (ids.length === 0) return [];
  const all = new Map(allCommands().map((c) => [c.id, c]));
  return ids
    .flatMap((id) => all.get(id) ?? [])
    .filter(fitsHere)
    .slice(0, HERE_SHOWN);
}
