// What a command works on, and what it says when that is not open. The palette
// offers only the commands that can do something now; a key of one that cannot
// says what is missing, so no key is silent.

import type { NoteMeta } from "../../../lib/vault/types";
import { isDraft } from "../drafts";
import { useWorkspace } from "../store";
import { goesInside, movable, noteAt } from "../tree";

/** The page open in the focused pane, if one is. */
export function openNote(): NoteMeta | undefined {
  const { place, notes } = useWorkspace.getState();
  return place.view === "page" && place.path ? noteAt(notes, place.path) : undefined;
}

const open = (fits: (note: NoteMeta) => boolean) => () => {
  const note = openNote();
  return note !== undefined && fits(note);
};

const NEEDS = {
  /** A page in front, of any kind. */
  page: { met: () => openNote() !== undefined, say: "Open a page first" },
  /** A page or a day of the journal, which have the panel beside them. */
  panel: { met: () => ["page", "journal"].includes(useWorkspace.getState().place.view), say: "Open a page first" },
  /** A page or a card, which can be moved and copied (a journal day and a project page cannot). */
  movable: { met: open(movable), say: "Open a page or a card first" },
  /** One that goes inside another page, and has its place beside others: a project too. */
  placed: { met: open(goesInside), say: "Open a page or a card first" },
  /** Something in front that has a file: a page, a whiteboard, a deck. */
  place: { met: () => /\.\w+$/.test(useWorkspace.getState().place.path ?? ""), say: "Open a page, a whiteboard or a deck first" },
  project: { met: () => openNote()?.kind === "project", say: "Open a project's page first" },
} as const;

export type Need = keyof typeof NEEDS;

/** What is missing for a command to do anything now, as a sentence; null when nothing is. */
export function missing(command: { needs?: Need; when?(): boolean; why?: string }): string | null {
  const need = command.needs && NEEDS[command.needs];
  if (need && !need.met()) {
    const { place } = useWorkspace.getState();
    // A new page is open, but it is no page before something is in it.
    return place.view === "page" && isDraft(place.path) ? "Write something on this page first" : need.say;
  }
  return command.when && !command.when() ? (command.why ?? "There is nothing here for this command to work on") : null;
}

/** Whether the palette offers a command here. */
export const fitsHere = (command: { needs?: Need; when?(): boolean }): boolean => missing(command) === null;
