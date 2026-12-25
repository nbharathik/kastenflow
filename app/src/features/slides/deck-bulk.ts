// What can be done to decks from the Slides home, one or several at once: move to a project, duplicate, trash. Each works deck by deck
// through the vault client, one failure skips one deck, and each says in one notice what it did, with one Undo for all of it.

import { copyOrSay } from "../../lib/said";
import type { DeckInfo, DeckMoved, VaultClient } from "../../lib/vault/types";
import { deckWent } from "../workspace/deck-went";
import type { NoticeHow } from "../workspace/notices";
import { reloadOpenPage } from "../workspace/page/open-page";
import { usePrefs } from "../workspace/prefs";
import { linkText } from "../../shell/open-menu/items";
import { useWorkspace } from "../workspace/store";
import { NotUndone, takeBack } from "../workspace/take-back";
import { insist, undoMany } from "../workspace/undo-many";
import type { Say, UndoAction } from "../workspace/undo";
import { duplicateDeck, renameDeck } from "./deck-actions";
import { moveDeckNotes } from "./deck-notes";
import { deckUi, forgetDeckUi, keepDeckUi } from "./deck-ui";
import { useDecks } from "./store";

/** What was done, and how to take it all back. */
export interface Done {
  text: string;
  undo?: UndoAction["run"];
  /** Nothing was done: the notice stays until it is closed. */
  failed?: boolean;
  /** Not all of it was done: the decks stay picked, to go on from there. */
  unfinished?: boolean;
}

/** Told after each deck, for a count while it runs. */
type Progress = (done: number, total: number) => void;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const counted = (n: number) => `${n.toLocaleString()} ${n === 1 ? "deck" : "decks"}`;

/** "“Pitch”" for one, "3 decks" for more. */
const named = (decks: readonly DeckInfo[]) => (decks.length === 1 ? `“${decks[0]!.title}”` : counted(decks.length));

/** The notice's end for what did not go: "; 2 could not be: why". */
const rest = (left: readonly string[], why: string) => (left.length === 0 ? "" : `; ${left.length} could not be: ${why}`);

/** Shows what was done, with its Undo. */
export function tell({ text, undo, failed }: Done): void {
  if (!text) return;
  const how: NoticeHow | undefined = undo ? { label: "Undo", run: undo } : failed ? "failed" : undefined;
  useWorkspace.getState().toast(text, how);
}

/** What keeps a deck by its path goes along: its tabs and its assistant's conversation, its star, its notes page and how its window stood. */
function follow(moves: readonly (readonly [string, string])[], relinked: readonly string[]): void {
  const deck = moves[0];
  if (!deck) return;
  const [from, to] = deck;
  deckWent(from, to);
  const ui = deckUi(from);
  if (ui) keepDeckUi(to, ui);
  forgetDeckUi(from);
  useWorkspace.getState().followMoves(new Map(moves));
  usePrefs.getState().moveFavourite(from, to);
  moveDeckNotes(from, to);
  // The pages that named the deck were written.
  for (const page of relinked) reloadOpenPage(page);
}

interface Moved extends DeckMoved {
  deck: DeckInfo;
}

/**
 * Takes one move back. The vault's own undo gives back every byte; where it cannot (a page or the deck was written in since, or the preview,
 * which keeps no history) the deck is moved again as it is now, so that nothing written since is lost.
 */
async function moveBack(client: VaultClient, moved: Moved): Promise<boolean> {
  const { deck, commit, moves, relinked, path } = moved;
  // Trashed, or moved on since: that was somebody's wish too.
  if (!(await client.decks()).some((each) => each.path === path)) return false;
  if (commit !== null) {
    try {
      await takeBack(client, commit);
      follow(moves.map(([from, to]) => [to, from] as const), relinked);
      return true;
    } catch (error) {
      if (!(error instanceof NotUndone)) throw error;
    }
  }
  const back = await client.moveDeck(path, deck.project ?? null);
  follow(back.moves, back.relinked);
  return true;
}

/** Gives a deck another name, with an Undo while it still has it. */
export async function renameTo(client: VaultClient, deck: DeckInfo, title: string, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const name = title.trim();
  if (!name || name === deck.title) return false;
  try {
    await renameDeck(client, deck.path, name);
  } catch (error) {
    say(`Not renamed: ${message(error)}`, { failed: true, again: () => renameTo(client, deck, title) });
    return false;
  }
  await useDecks.getState().load();
  const now = () => useDecks.getState().list.find((each) => each.path === deck.path);
  say(`Renamed “${deck.title}” to “${name}”`, { label: "Undo", run: (say) => renameTo(client, { ...deck, title: name }, deck.title, say), fits: () => now()?.title === name });
  return true;
}

/** Moves the decks to a project called `where`, or with null out of any. One that is there already is passed over. */
export async function moveDecks(client: VaultClient, decks: readonly DeckInfo[], project: string | null, where: string, progress?: Progress): Promise<Done> {
  const going = decks.filter((deck) => (deck.project ?? null) !== project);
  const moved: Moved[] = [];
  const left: string[] = [];
  let why = "";
  for (const [i, deck] of going.entries()) {
    try {
      const done = await client.moveDeck(deck.path, project);
      follow(done.moves, done.relinked);
      if (done.moves.length > 0) moved.push({ ...done, deck });
    } catch (error) {
      left.push(deck.title);
      why ||= message(error);
    }
    progress?.(i + 1, going.length);
  }
  await useDecks.getState().load();
  if (moved.length === 0) return left.length > 0 ? { text: `Not moved: ${why}`, failed: true } : { text: project ? `Already in ${where}` : "Not in any project" };
  const place = project ? `to ${where}` : `out of ${moved.length === 1 ? "its project" : "their projects"}`;
  return {
    text: `Moved ${named(moved.map((each) => each.deck))} ${place}${rest(left, why)}`,
    // The latest first: two decks on one page were moved one after the other, and are taken back the other way round.
    undo: undoMany([...moved].reverse(), {
      name: (each) => each.deck.title,
      back: (each) => moveBack(client, each),
      did: "put back",
      gone: "is somewhere else by now",
      then: () => useDecks.getState().load(),
    }),
  };
}

/** Saves a copy of each deck beside it. Undo trashes the copies. */
export async function duplicateDecks(client: VaultClient, decks: readonly DeckInfo[], progress?: Progress): Promise<Done> {
  const made: { deck: DeckInfo; path: string }[] = [];
  const left: string[] = [];
  let why = "";
  for (const [i, deck] of decks.entries()) {
    try {
      made.push({ deck, path: await duplicateDeck(client, deck.path, `${deck.title} copy`, deck.project) });
    } catch (error) {
      left.push(deck.title);
      why ||= message(error);
    }
    progress?.(i + 1, decks.length);
  }
  await useDecks.getState().load();
  if (made.length === 0) return { text: `Not duplicated: ${why}`, failed: true };
  return {
    text: made.length === 1 ? `Made “${made[0]!.deck.title} copy”${rest(left, why)}` : `Made ${made.length.toLocaleString()} copies${rest(left, why)}`,
    undo: undoMany(made, {
      name: (each) => `${each.deck.title} copy`,
      back: (each) => insist((say) => useWorkspace.getState().trash(each.path, true, say)),
      did: "taken back",
      gone: "was gone already",
    }),
  };
}

/** Moves each deck to the trash; Undo brings them all back, with their stars. */
export async function trashDecks(client: VaultClient, decks: readonly DeckInfo[], progress?: Progress): Promise<Done> {
  const stars = new Set(usePrefs.getState().favourites);
  const gone: { deck: DeckInfo; trashed: string }[] = [];
  const left: string[] = [];
  let why = "";
  for (const [i, deck] of decks.entries()) {
    const trashed = await useWorkspace.getState().trash(deck.path, true, (text) => void (why ||= text));
    if (trashed) gone.push({ deck, trashed });
    else left.push(deck.title);
    progress?.(i + 1, decks.length);
  }
  if (gone.length === 0) return { text: `Not moved to the trash: ${why}`, failed: true };
  let there: ReadonlySet<string> | null = null;
  return {
    text: `Moved ${named(gone.map((each) => each.deck))} to the trash${rest(left, why)}`,
    undo: undoMany(gone, {
      name: (each) => each.deck.title,
      first: async () => {
        const list = await client.listTrash().catch(() => null);
        there = list && new Set(list.map((item) => item.trashed));
      },
      back: async ({ deck, trashed }) => {
        if (there && !there.has(trashed)) return false;
        const path = await client.restoreDeck(trashed);
        const { favourites, toggleFavourite } = usePrefs.getState();
        if (stars.has(deck.path) && !favourites.includes(path)) toggleFavourite(path);
        return true;
      },
      did: "restored",
      gone: "was already back",
      then: () => useDecks.getState().load(),
    }),
  };
}

/** Puts a link to each deck on the clipboard, a line each, to paste into a page. */
export async function copyDecks(decks: readonly DeckInfo[]): Promise<Done> {
  const links = decks.flatMap(({ path }) => linkText({ view: "slides", path }) ?? []);
  const what = links.length === 1 ? "the link" : "the links";
  // It says itself when the computer refuses, and the decks stay picked.
  if (!(await copyOrSay(links.join("\n"), what))) return { text: "", unfinished: true };
  return { text: links.length === 1 ? "Link copied" : `Copied the links to ${counted(links.length)}` };
}

/** Decks opened beside at once, at most: each is an editor of its own. */
const MOST_BESIDE = 8;

/** Opens the decks in the pane to the right, the first of them in front. */
export function openBeside(paths: readonly string[]): void {
  const { openPath, openTabs, toast } = useWorkspace.getState();
  const [first, ...others] = paths.slice(0, MOST_BESIDE);
  if (first === undefined) return;
  openPath(first, "right");
  if (others.length === 0) return;
  // The pane to the right has the focus by now, so the others join the first one there.
  openTabs(others.map((path) => ({ view: "slides" as const, path })));
  openPath(first, "tab");
  if (paths.length > MOST_BESIDE) toast(`Opened the first ${MOST_BESIDE} beside`);
}

/** Stars every one of them, or takes the stars away when all have one. */
export function starDecks(paths: readonly string[]): void {
  const { favourites, toggleFavourite } = usePrefs.getState();
  const starred = new Set(favourites);
  const all = paths.every((path) => starred.has(path));
  for (const path of paths) if (starred.has(path) === all) toggleFavourite(path);
}
