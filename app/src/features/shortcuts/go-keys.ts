// "G, then a letter" goes to a view: two keys, one after the other, which
// work while single letters may do things (Settings) and nothing is written.
// Each letter names the command it runs; the words come from the command.

import { usePrefs } from "../workspace/prefs";

export const GO_KEYS: Readonly<Record<string, string>> = {
  H: "home",
  I: "inbox",
  J: "journal",
  T: "tasks",
  C: "calendar",
  P: "projects",
  W: "boards",
  S: "slides",
  L: "library",
  D: "tags",
  G: "graph",
  R: "references",
  K: "collections",
  M: "highlights",
  A: "chat",
  Y: "history",
};

/** The two keys as they are written. */
export const goWritten = (letter: string): string => `G then ${letter}`;

/** The two keys that run a command, or "" when it has none or single letters are off. */
export function goLabel(id: string): string {
  if (!usePrefs.getState().singleKeys) return "";
  const letter = Object.keys(GO_KEYS).find((key) => GO_KEYS[key] === id);
  return letter ? goWritten(letter) : "";
}

/** A command's name without what every one of these says. */
export const viewName = (label: string): string => label.replace(/^Go to /, "");
