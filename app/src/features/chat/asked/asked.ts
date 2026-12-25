// What a question from a page was about: which passage of which page. The
// question keeps the passage itself as its context, so this can be read off
// a chat from an earlier run too; what is held here is only the way back to
// the very words while the app is open (the editor follows them through edits).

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

/** The answers put in the passage's place are the passage from then on. */
export function alsoReads(asked: Asked, letters: string): void {
  if (!asked.letters.includes(letters)) asked.letters.push(letters);
}

/** Questions whose answer is about the passage, and never goes in its place. */
export const EXPLAIN = "Explain this in plain words.";
export const RELATED = "Which of my notes are related to this? List them with a line on how each connects.";

/** The passage a question was asked about: the last one the person gave it from a page. */
function passageOf(question: UserMessage): ContextChip | undefined {
  if (question.text === EXPLAIN || question.text === RELATED) return undefined;
  return question.context.findLast((chip) => chip.kind === "selection" && chip.selection?.pinned && chip.selection.source.kind === "page");
}

/** What the answer `id` can take the place of; null when it was not asked about a passage. */
export function askedOf(thread: Thread | undefined, id: string): Asked | null {
  const at = thread?.messages.findIndex((m) => m.id === id) ?? -1;
  const question = at > 0 ? thread!.messages.slice(0, at).findLast((m): m is UserMessage => m.role === "user") : undefined;
  const chip = question && passageOf(question);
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
