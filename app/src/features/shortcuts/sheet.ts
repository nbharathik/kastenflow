// What the sheet of all keys lists, and in which order: first the keys of the
// view in front, then the ones that work anywhere, then every other place.
// The person's keys come from the keymap, a view's own from its table.

import { EDITOR_SHORTCUTS } from "../workspace/overlays/commands";
import type { Place } from "../workspace/layout";
import { BOARD_KEYS } from "./board-keys";
import { KEY_SECTIONS, commandLabel, editorKeys } from "./catalog";
import { GO_KEYS, goWritten } from "./go-keys";
import { formatBinding, isMac, type Keymap } from "./keymap";

/** Keys as they are written, and what they do. */
export type KeyLine = [keys: string, does: string];

export interface KeyTable {
  title: string;
  rows: KeyLine[];
}

export interface SheetRow {
  keys: string;
  does: string;
  /** The person changed this key. */
  changed?: boolean;
}

export interface SheetSection {
  title: string;
  rows: SheetRow[];
}

export type Spot = "anywhere" | "text" | "list" | "board" | "deck" | "chat" | "calendar";

export interface SheetGroup {
  spot: Spot;
  title: string;
  /** The keys of what is in front now. */
  here: boolean;
  sections: SheetSection[];
}

/** Clicks that choose where a page opens; not keys, so not configurable. */
const CLICKS: KeyLine[] = [
  ["Ctrl+click", "Open a link or page in a new tab"],
  ["Shift+click", "Open it in the side stack"],
  ["Alt+click", "Open it in a split"],
];

/** The keys of a list (ui/useListKeys.ts); the letters can be turned off in Settings. */
const LISTS: KeyLine[] = [
  ["↑ ↓", "Move"],
  ["Enter", "Open"],
  ["Space", "Open beside, and close it; in to-dos, tick"],
  ["→ ←", "Open beside, and close it; on a group, open and fold"],
  ["Ctrl+Space", "Pick"],
  ["Shift+↑ ↓", "Pick a run"],
  ["Ctrl+A", "Pick all in sight"],
  ["Esc", "Let go of what is picked, then the page beside"],
  ["Del", "Move to the trash"],
  ["F3", "In Search: the next hit, and with Shift the one before"],
];
const LIST_LETTERS: KeyLine[] = [
  ["J K", "Move"],
  ["X", "Pick"],
  ["C", "Make a new one"],
  ["/", "Filter"],
  ["S D M T", "Set the status, the date, the place or a tag"],
];
/** What becomes of an item of the Inbox, one key each (features/inbox). */
const INBOX: KeyLine[] = [
  ["1 2 3", "File it in one of the places suggested"],
  ["M", "Somewhere else"],
  ["A", "Make it a task"],
  ["T", "Add a tag"],
  ["B", "Put it on a whiteboard"],
  ["P", "Keep it as a page"],
  ["Y", "Write it into today's journal"],
  ["D", "Have it come back on a day"],
  ["U", "Undo"],
];

/** What the page of all projects has besides. */
const PROJECT_KEYS: KeyLine[] = [
  ["C", "Make a project"],
  ["T", "Tick the next step"],
  ["A", "Add a to-do"],
  ["N", "Write a page in it"],
  ["O", "What was worked on last"],
  ["S", "Status and health"],
  ["D", "Deadline"],
  ["P", "Pin or unpin"],
];

const CALENDAR_KEYS: KeyLine[] = [
  ["← →", "Earlier, later"],
  ["T", "Today"],
  ["M W A", "Month, week, agenda"],
  ["H", "The hours of the week"],
  ["Alt+← ↑ → ↓", "Move the chip in use by a day or a week"],
  ["Alt+Shift+← →", "Move the end of its dates"],
];

/** A row of keys that are letters, figures or signs on their own: "K", "R, O", "1 to 9, 0", "+ and −". */
const A_LETTER = /^[A-Z0-9+.\\\]](?![\w+])/;

const NAMES: Record<Spot, string> = {
  anywhere: "Anywhere",
  text: "In a text",
  list: "In a list",
  board: "On a whiteboard",
  deck: "In a deck",
  chat: "In a chat",
  calendar: "In the calendar",
};

/** Where the keys that work in front come from. Null: the view has none of its own. */
export function spotOf(place: Place, focus: Element | null = null): Spot | null {
  // Beside the view: the chat, a page in a peek or on the side stack, the sidebar's tree.
  if (focus?.closest(".kasten-chat-dock, .kasten-ai-panels")) return "chat";
  if (focus?.closest(".kasten-peek-side, .kasten-stack")) return "text";
  if (focus?.closest('nav[aria-label="Sidebar"] [role="tree"]')) return "list";
  if (place.view === "calendar") return "calendar";
  if (place.view === "page" || place.view === "journal") return "text";
  if (place.view === "boards") return place.path ? "board" : "list";
  if (place.view === "slides") return place.path ? "deck" : "list";
  if (place.view === "chat") return "chat";
  return ["inbox", "library", "tasks", "trash", "tags", "overview", "highlights", "collections", "projects", "references", "reviews", "published", "skills", "agents", "automations", "search"].includes(place.view) ? "list" : null;
}

// Not Cmd on a Mac, whose Cmd+Space is the system's.
const written = (keys: string) => (keys === "Ctrl+Space" && isMac() ? "⌃Space" : editorKeys(keys));
const lines = (rows: readonly KeyLine[]): SheetRow[] => rows.map(([keys, does]) => ({ keys: written(keys), does }));
const table = ({ title, rows }: KeyTable): SheetSection => ({ title, rows: lines(rows) });

interface SheetParts {
  keymap: Keymap;
  overrides: Keymap;
  /** Single letters do things in lists. */
  letters: boolean;
  /** The Slides editor's keys, written for this system, once they are loaded. */
  deck: SheetSection[];
  /** What had the focus when it was asked for. */
  focus?: Element | null;
  /** What is in front, when it is not what the tab shows: a board inside a page. */
  here?: Spot | null;
}

export function sheetGroups(place: Place, { keymap, overrides, letters, deck, focus, here }: SheetParts): SheetGroup[] {
  const mac = isMac();
  const commands = KEY_SECTIONS.map(({ title, ids }): SheetSection => ({
    title: title === "Anywhere" ? "The app" : title,
    rows: ids.filter((id) => keymap[id]?.length).map((id) => ({ keys: keymap[id]!.map((k) => formatBinding(k, mac)).join(" or "), does: commandLabel(id), changed: id in overrides })),
  }));
  commands[1]!.rows.push(...lines(CLICKS));
  if (letters) commands[2]!.rows.push(...Object.entries(GO_KEYS).map(([letter, id]) => ({ keys: goWritten(letter), does: commandLabel(id) })));
  if (letters) commands[0]!.rows.push({ keys: "?", does: "This list, when not in a text" });
  const chat = EDITOR_SHORTCUTS.filter((s) => s.title === "Chat");
  const sections: Record<Spot, SheetSection[]> = {
    anywhere: commands,
    text: EDITOR_SHORTCUTS.filter((s) => s.title !== "Chat").map(table),
    list: [
      { title: "Move and pick", rows: lines(LISTS) },
      ...(letters ? [{ title: "Letters", rows: lines(LIST_LETTERS) }, { title: "In the Inbox", rows: lines(INBOX) }] : []),
      ...(letters && place.view === "projects" ? [{ title: "Projects", rows: lines(PROJECT_KEYS) }] : []),
    ],
    board: BOARD_KEYS.map((keys) => table(letters ? keys : { ...keys, rows: keys.rows.filter(([key]) => !A_LETTER.test(key)) })),
    deck,
    chat: chat.map(({ rows }) => table({ title: "Message box", rows })),
    calendar: [{ title: "Calendar", rows: lines(CALENDAR_KEYS) }],
  };
  // The Inbox's own keys come first there.
  if (place.view === "inbox") sections.list.reverse();
  const front = here ?? spotOf(place, focus);
  const order: Spot[] = ["anywhere", "text", "list", "board", "deck", "chat", "calendar"];
  return order
    .sort((a, b) => Number(b === front) - Number(a === front))
    .map((spot) => ({
      spot,
      title: spot === front ? `Here: ${NAMES[spot].toLowerCase()}` : NAMES[spot],
      here: spot === front,
      sections: sections[spot].filter((s) => s.rows.length > 0),
    }))
    .filter((group) => group.sections.length > 0);
}

/** The rows whose keys, words or place hold every word asked for. */
export function searchSheet(groups: readonly SheetGroup[], query: string): SheetGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...groups];
  return groups
    .map((group) => ({
      ...group,
      sections: group.sections
        .map((section) => ({
          ...section,
          rows: section.rows.filter((row) => {
            const text = `${row.keys} ${row.does} ${section.title} ${group.title}${row.changed ? " changed" : ""}`.toLowerCase();
            return words.every((word) => text.includes(word));
          }),
        }))
        .filter((section) => section.rows.length > 0),
    }))
    .filter((group) => group.sections.length > 0);
}

/** What a key does in a text, where the text sees it before the app: null when it is free there. */
export function textUseOf(binding: string): string | null {
  const wanted = formatBinding(binding, false);
  for (const { title, rows } of EDITOR_SHORTCUTS) {
    if (title !== "Writing" && title !== "Blocks") continue;
    for (const [keys, does] of rows) {
      if (!/^(?:Ctrl|Alt)\+/.test(keys)) continue;
      // "Ctrl+Alt+1 / 2 / 3" is three keys.
      const [first, ...others] = keys.replace(/ \(.*\)$/, "").split(" / ");
      const held = first!.slice(0, first!.lastIndexOf("+") + 1);
      if ([first, ...others.map((key) => held + key)].includes(wanted)) return does;
    }
  }
  return null;
}
