// Asking from a page: about the text selected in it, or from the cursor. The
// text goes to the chat as its context, the question in plain words the person
// can read, and the way back into the page is remembered for the answer
// (asked.ts).

import { TextSelection } from "@milkdown/kit/prose/state";

import { openChat } from "../frame";
import type { LiveEditor } from "../../pages/editor/ai/live";
import { pageText } from "../../pages/editor/ai/place";
import { track } from "../../pages/editor/ai/tracked";
import { tight, wordsIn } from "../../pages/editor/ai/words";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteChip } from "../context";
import { stopCatching, typedMeanwhile } from "../focus";
import { giveBack } from "../message-drafts";
import { chatModelFor } from "../prefs";
import { MAX_KEPT, selectionChip } from "../selection/chip";
import { runInChat } from "../run-action";
import { fieldsFor } from "../saved-actions/dialogs";
import { useChat } from "../store";
import { keptCount } from "../store-selection";
import { chipKey, type Chip } from "../thread";
import type { AiAction } from "../types";
import { EXPLAIN, onlyRead, RELATED, rememberAsked, rememberSpot } from "./asked";

/** A skill as the menus list it. */
export interface SkillChoice {
  path: string;
  title: string;
  hint: string;
}

export type Ask = { kind: "shorter" | "clearer" | "fix" | "list" | "explain" | "related" | "own" } | { kind: "translate"; language: string } | { kind: "skill"; skill: SkillChoice } | { kind: "action"; action: AiAction };

const ONLY = "Answer with the new text only.";

/** What the chat is asked, as the person sees it; null for a question of their own. */
export function wordsOf(ask: Ask): string | null {
  switch (ask.kind) {
    case "shorter":
      return `Make this shorter. ${ONLY}`;
    case "clearer":
      return `Make this clearer, and keep what it says. ${ONLY}`;
    case "fix":
      return `Fix the spelling and grammar, and change nothing else. ${ONLY}`;
    case "list":
      return `Turn this into a list. ${ONLY}`;
    case "translate":
      return `Translate this to ${ask.language}. ${ONLY}`;
    case "explain":
      return EXPLAIN;
    case "related":
      return RELATED;
    case "skill":
      return `Use the skill [[${ask.skill.title}]] on this text.`;
    case "action":
      return ask.action.instruction;
    case "own":
      return null;
  }
}

/** What is asked from the cursor: a question of one's own, or something that needs no words. */
export type AskHere = { kind: "ask" | "continue" | "summarize" } | { kind: "action"; action: AiAction };

export const CONTINUE = `Go on writing from where this text ends, in the same voice. ${ONLY}`;
export const SUMMARIZE = `Summarise this page in a few short points. ${ONLY}`;

/** The most text before the cursor that goes with "Continue writing"; the page itself goes too. */
const BEFORE = 1_500;

/** The skills that can be used on a text; none when they cannot be read. */
export async function skillChoices(): Promise<SkillChoice[]> {
  try {
    return await (await import("../skills")).skillsForChat();
  } catch {
    return [];
  }
}

/** The selected text of an editor as a chip kept with the chat, followed in the page from now on. */
function chipOf(editor: LiveEditor): { chip: Chip; page: Chip } | null {
  const { view } = editor;
  const { doc, selection } = view.state;
  const range = tight(doc, selection);
  const key = editor.page();
  const note = key ? useWorkspace.getState().notes.find((n) => n.id === key || n.path === key) : undefined;
  if (!range || !note) return null;
  const text = pageText(doc, "ask", range, editor.serialize).selection;
  const asked = rememberAsked(note.path, text, wordsIn(doc, range.from, range.to).text);
  track(view, asked.id, range);
  return { chip: selectionChip({ source: { kind: "page", path: note.path }, text, title: titleOf(note) }, true), page: noteChip(note) };
}

/** Opens the chat with the selected text and asks; whether a question went. */
export async function askSelection(editor: LiveEditor, ask: Ask): Promise<boolean> {
  let words = wordsOf(ask);
  if (ask.kind === "action") {
    words = await fieldsFor(ask.action);
    if (words === null) return false;
    if (ask.action.writes === "none") onlyRead(words);
  }
  const made = chipOf(editor);
  if (!made) {
    useWorkspace.getState().toast("This page is not saved yet. Give it a moment and ask again");
    return false;
  }
  const { chip, page } = made;
  const chat = useChat.getState();
  const shown = chat.active ? chat.threads[chat.active] : undefined;
  // A chat that is answering, or holds all the text it can, is left alone.
  const id = shown && !shown.streaming && keptCount(shown) < MAX_KEPT ? shown.id : chat.start({ open: true, context: [{ ...page, origin: "auto" }] });
  // The text asked about is the last of what the chat was given.
  chat.removeChip(id, chipKey(chip));
  chat.keepSelection(id, chip);
  // The words around it say what it means: the page goes too.
  if (ask.kind === "explain" || ask.kind === "action") chat.addChip(id, page);
  if (ask.kind === "skill") {
    const skill = useWorkspace.getState().notes.find((n) => n.path === ask.skill.path);
    if (skill) chat.addChip(id, noteChip(skill));
  }
  openChat();
  // The chip says what was asked about; the page's toolbar for selected text goes, so that the page can be read.
  const { state } = editor.view;
  editor.view.dispatch(state.tr.setSelection(TextSelection.near(state.selection.$to, -1)));
  return words ? sendOrKeep(id, words) : false;
}

/** Asks in the thread; with nothing to answer, the question waits in the box and the chat says what is missing. */
async function sendOrKeep(id: string, words: string): Promise<boolean> {
  if (useChat.getState().providers === null) await useChat.getState().loadProviders();
  const thread = useChat.getState().threads[id];
  if (thread && chatModelFor(thread, useChat.getState().providers) && (await useChat.getState().send(id, words))) return true;
  giveBack(id, words);
  return false;
}

/** The text that ends at the cursor, from the start of a block. */
function textBefore({ view, serialize }: LiveEditor): string {
  const { doc, selection } = view.state;
  let from = selection.to;
  doc.forEach((node, at) => {
    if (at < selection.to && (selection.to - at <= BEFORE || at + node.nodeSize >= selection.to)) from = Math.min(from, at);
  });
  return pageText(doc, "ask", { from, to: selection.to }, serialize).selection;
}

/** Opens the chat about the page with the cursor in it; the answer can go in where the cursor is. Whether a question went. */
export async function askHere(editor: LiveEditor, ask: AskHere): Promise<boolean> {
  const { view } = editor;
  const key = editor.page();
  const note = key ? useWorkspace.getState().notes.find((n) => n.id === key || n.path === key) : undefined;
  if (!note) {
    stopCatching();
    useWorkspace.getState().toast("This page is not saved yet. Give it a moment and ask again");
    return false;
  }
  const page = noteChip(note);
  // A change to review is a chat of its own, and nothing goes in the page from here.
  if (ask.kind === "action" && ask.action.writes === "propose") return runInChat(ask.action.slug, [page]);
  const at = { from: view.state.selection.to, to: view.state.selection.to };
  const before = ask.kind === "continue" ? textBefore(editor) : "";
  let words = ask.kind === "continue" ? CONTINUE : ask.kind === "summarize" ? SUMMARIZE : null;
  if (ask.kind === "action") {
    words = await fieldsFor(ask.action);
    if (words === null) return false;
    if (ask.action.writes === "none") onlyRead(words);
  }
  const chat = useChat.getState();
  const shown = chat.active ? chat.threads[chat.active] : undefined;
  // A question of one's own starts on an empty chat, where the first things to ask are offered.
  const free = shown && !shown.streaming && (ask.kind === "ask" ? shown.messages.length === 0 : keptCount(shown) < MAX_KEPT);
  const id = free ? shown.id : chat.start({ open: true, context: [{ ...page, origin: "auto" }] });
  if (free) chat.addChip(id, page);
  if (before) chat.keepSelection(id, selectionChip({ source: { kind: "page", path: note.path }, text: before, title: titleOf(note) }, true));
  const thread = useChat.getState().threads[id];
  if (thread) track(view, rememberSpot(thread, note.path).id, at);
  const typed = typedMeanwhile();
  if (typed) giveBack(id, typed);
  openChat();
  return words ? sendOrKeep(id, words) : false;
}
