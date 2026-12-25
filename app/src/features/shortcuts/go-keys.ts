// G, then a letter: to a view. A small table read by the window's keys, the
// hint, the sheet of all keys, menus and tooltips. Each letter runs the
// command that goes there, so a view has one way in however it is asked for.
// G itself is no list's key (ui/list-core.ts); a view that uses it (a
// whiteboard's sections) keeps it.

/** The letter after G, and the command it runs, in the order the hint shows them. */
export const GO_KEYS: readonly (readonly [letter: string, command: string])[] = [
  ["H", "home"],
  ["I", "inbox"],
  ["J", "journal"],
  ["T", "tasks"],
  ["C", "calendar"],
  ["P", "projects"],
  ["L", "library"],
  ["D", "tags"],
  ["W", "boards"],
  ["S", "slides"],
  ["G", "graph"],
  ["R", "references"],
  ["K", "collections"],
  ["M", "highlights"],
  ["A", "chat"],
  ["Y", "history"],
];

/** What the hint and the sheet call each place: the view's own name, without "Go to". */
export const GO_NAMES: Readonly<Record<string, string>> = {
  home: "Home",
  inbox: "Inbox",
  journal: "Journal",
  tasks: "Tasks",
  calendar: "Calendar",
  projects: "Projects",
  library: "Card Library",
  tags: "Tag Database",
  boards: "Whiteboards",
  slides: "Slides",
  graph: "Graph",
  references: "References",
  collections: "Collections",
  highlights: "Highlights",
  chat: "Chat",
  history: "History",
};

/** The command a letter runs after G. */
export const goCommand = (letter: string): string | undefined => GO_KEYS.find(([key]) => key === letter.toUpperCase())?.[1];

/** "G T" for a command G and a letter run, or "". */
export function goLabel(command: string): string {
  const found = GO_KEYS.find(([, id]) => id === command);
  return found ? `G ${found[0]}` : "";
}
