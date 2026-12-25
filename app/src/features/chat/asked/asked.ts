// What a question from a page was about: which passage of which page. The
// question keeps the passage itself as its context, so this can be read off
// a chat from an earlier run too; what is held here is only the way back to
// the very words while the app is open (the editor follows them through edits).

import { create } from "zustand";

import { useWorkspace } from "../../workspace/store";
import { nowAt } from "../../workspace/drafts";
import { noteAt } from "../../workspace/tree";
import { lettersOf } from "../../pages/editor/ai/words";
import { plainText } from "../markdown/plain";
import type { Thread, UserMessage } from "../thread";
import type { ContextChip } from "../types";

export interface Asked {
  /** Names the passage: the page and its words. */
  id: string;
  path: string;
  /** Ways the passage may be read in the page now, as letters without spaces: the words asked about, and what was put in their place since. */
  letters: string[];
  /** Asked with nothing selected: the answer goes in where the cursor was, and takes nothing's place. */
  caret?: true;
}

/** Passages asked about since the app opened. A chat from an earlier run has none, and its words are looked for by themselves. */
const known = new Map<string, Asked>();
const MOST = 200;

const idOf = (path: string, text: string) => `${path}\u0000${text}`;

/** Remembers a passage as the page has it (`letters`); `text` is what the question carries. */
export function rememberAsked(path: string, text: string, letters: string): Asked {
  const asked = { id: idOf(path, text), path, letters: [letters] };
  known.delete(asked.id);
  known.set(asked.id, asked);
  if (known.size > MOST) known.delete(known.keys().next().value!);
  return asked;
}

/** A question asked from the cursor in a page, in a thread that had `after` messages by then. */
interface Spot {
  after: number;
  asked: Asked;
  /** The passages the thread had with it then: they are not what its answer is about. */
  beside: string[];
}

/** Where the answers of a thread go in, for what was asked from a cursor since the app opened. */
export const useSpots = create<Record<string, Spot[]>>()(() => ({}));
let spots = 0;

const passages = (chips: readonly ContextChip[]): string[] => chips.flatMap(({ selection }) => (selection?.pinned && selection.source.kind === "page" ? [idOf(selection.source.path, selection.text)] : []));

/** Remembers the cursor in the page at `path` as the place for what `thread` answers from now on. */
export function rememberSpot(thread: Thread, path: string): Asked {
  const asked: Asked = { id: `${path}\u0000\u0000${++spots}`, path, letters: [], caret: true };
  useSpots.setState((all) => ({ [thread.id]: [...(all[thread.id] ?? []), { after: thread.messages.length, asked, beside: passages(thread.context) }].slice(-20) }));
  return asked;
}

/** Actions whose answer is only read, by their words. */
const read = new Set<string>();
export const onlyRead = (words: string): void => void read.add(words);

/** The answers put in the passage's place are the passage from then on. */
export function alsoReads(asked: Asked, letters: string): void {
  if (!asked.letters.includes(letters)) asked.letters.push(letters);
}

/** Questions whose answer is about the passage, and never goes in its place. */
export const EXPLAIN = "Explain this in plain words.";
export const RELATED = "Which of my notes are related to this? List them with a line on how each connects.";

const isRead = (words: string): boolean => words === EXPLAIN || words === RELATED || read.has(words);

/** The passage a question was asked about: the last one the person gave it from a page. */
function passageOf(question: UserMessage): ContextChip | undefined {
  return question.context.findLast((chip) => chip.kind === "selection" && chip.selection?.pinned && chip.selection.source.kind === "page");
}

/** What the answer `id` can take the place of, or where it goes in; null when it was asked about no place in a page. */
export function askedOf(thread: Thread | undefined, id: string): Asked | null {
  const at = thread?.messages.findIndex((m) => m.id === id) ?? -1;
  const question = at > 0 ? thread!.messages.slice(0, at).findLast((m): m is UserMessage => m.role === "user") : undefined;
  if (!question || isRead(question.text)) return null;
  const chip = passageOf(question);
  const about = chip?.selection ? idOf(chip.selection.source.path, chip.selection.text) : null;
  const spot = useSpots.getState()[thread!.id]?.findLast((one) => one.after < at);
  if (spot && (about === null || spot.beside.includes(about))) return spot.asked;
  if (!chip?.selection) return null;
  const { source, text } = chip.selection;
  const mine = known.get(idOf(source.path, text));
  if (mine) return mine;
  // The words as they were selected, or their Markdown without its marks.
  return { id: idOf(source.path, text), path: source.path, letters: [...new Set([lettersOf(text), lettersOf(plainText(text))])] };
}

/** The page the passage is on, where it is now; null when it is gone. */
export function pageOf(asked: Asked): { path: string; page: string } | null {
  const path = nowAt(asked.path);
  const note = noteAt(useWorkspace.getState().notes, path);
  return note ? { path: note.path, page: note.id ?? note.path } : null;
}
