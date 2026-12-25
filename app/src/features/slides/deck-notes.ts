// A deck's notes: an ordinary page of the vault that belongs to one deck, for the research, ideas and drafts behind it. Being a page, it
// has everything a page has (styles, sub-pages, links to pages and decks, history), and agents read and edit it with the page tools.
// It is opened at the side of the deck (the side peek), made the first time it is asked for, and found again by the page's id, which a
// rename or a move does not change. A page tagged `deck-notes` and titled after the deck is found too, so notes an agent made count.

import type { NoteMeta } from "../../lib/vault/types";
import { usePeek } from "../peek/store";
import { useWorkspace } from "../workspace/store";

export const DECK_NOTES_TAG = "deck-notes";
const KEY = "kasten.deckNotes";

type Remembered = Record<string, string>;

function remembered(): Remembered {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return saved && typeof saved === "object" ? (saved as Remembered) : {};
  } catch {
    return {};
  }
}

function remember(deckPath: string, id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...remembered(), [deckPath]: id }));
  } catch {
    // Without storage the notes are still found by their tag and title.
  }
}

/** The deck went to another place in the vault: its notes stay its own. */
export function moveDeckNotes(from: string, to: string): void {
  const id = remembered()[from];
  if (id) remember(to, id);
}

export const notesTitle = (deckTitle: string) => `${deckTitle.trim() || "Untitled presentation"} notes`;

/** The notes page of a deck, if it has one. */
export function findDeckNotes(deckPath: string, deckTitle: string, notes: readonly NoteMeta[]): NoteMeta | null {
  const id = remembered()[deckPath];
  const byId = id ? notes.find((note) => note.id === id) : undefined;
  if (byId) return byId;
  const title = notesTitle(deckTitle).toLowerCase();
  // A page already kept for another deck is that deck's, even when the titles match (two new decks are both "Untitled presentation").
  const others = Object.entries(remembered()).filter(([path]) => path !== deckPath);
  const ownedElsewhere = (note: NoteMeta) => note.id !== undefined && others.some(([, other]) => other === note.id);
  return notes.find((note) => (note.tags ?? []).includes(DECK_NOTES_TAG) && note.title.toLowerCase() === title && !ownedElsewhere(note)) ?? null;
}

/** The project a deck is in (`projects/<name>/…`), or none. */
export function projectOf(deckPath: string): string | null {
  const match = /^projects\/([^/]+)\//.exec(deckPath.replaceAll("\\", "/"));
  return match?.[1] ?? null;
}

/** Opens the deck's notes at the side (from the Slides home), making them first if the deck has none yet. */
export async function openDeckNotes(deckPath: string, deckTitle: string): Promise<void> {
  const page = await ensureDeckNotes(deckPath, deckTitle);
  if (page) usePeek.getState().open(page.path, "side");
}

const pending = new Map<string, Promise<NoteMeta | null>>();

/** The deck's notes page, made now if the deck has none yet. Asked twice at once (a double click), it is made once. */
export function ensureDeckNotes(deckPath: string, deckTitle: string): Promise<NoteMeta | null> {
  const running = pending.get(deckPath);
  if (running) return running;
  const started = makeDeckNotes(deckPath, deckTitle).finally(() => pending.delete(deckPath));
  pending.set(deckPath, started);
  return started;
}

async function makeDeckNotes(deckPath: string, deckTitle: string): Promise<NoteMeta | null> {
  const workspace = useWorkspace.getState();
  let page = findDeckNotes(deckPath, deckTitle, workspace.notes);
  if (!page) {
    const made = await workspace.create(
      {
        kind: "page",
        title: notesTitle(deckTitle),
        project: projectOf(deckPath),
        tags: [DECK_NOTES_TAG],
        body: `Research, ideas and drafts for the deck **${deckTitle.trim() || "Untitled presentation"}**. Add a sub-page for each topic, and type \`[[\` to link a page or a deck.\n`,
      },
      false,
    );
    if (!made) return null;
    page = made.meta;
  }
  if (page.id) remember(deckPath, page.id);
  return page;
}
