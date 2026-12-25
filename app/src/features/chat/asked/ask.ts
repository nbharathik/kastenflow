// Asking about text selected in a page. The text goes to the chat as its
// context, the question in plain words the person can read, and the way back
// to the text is remembered for the answer (asked.ts).

import { TextSelection } from "@milkdown/kit/prose/state";

import { openChat } from "../frame";
import type { LiveEditor } from "../../pages/editor/ai/live";
import { pageText } from "../../pages/editor/ai/place";
import { track } from "../../pages/editor/ai/tracked";
import { tight, wordsIn } from "../../pages/editor/ai/words";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteChip } from "../context";
import { giveBack } from "../message-drafts";
import { chatModelFor } from "../prefs";
import { MAX_KEPT, selectionChip } from "../selection/chip";
import { useChat } from "../store";
import { keptCount } from "../store-selection";
import { chipKey, type Chip } from "../thread";
import { EXPLAIN, RELATED, rememberAsked } from "./asked";

/** A skill as the menus list it. */
export interface SkillChoice {
  path: string;
  title: string;
  hint: string;
}

export type Ask = { kind: "shorter" | "clearer" | "explain" | "related" | "own" } | { kind: "translate"; language: string } | { kind: "skill"; skill: SkillChoice };

const ONLY = "Answer with the new text only.";

/** What the chat is asked, as the person sees it; null for a question of their own. */
export function wordsOf(ask: Ask): string | null {
  switch (ask.kind) {
    case "shorter":
      return `Make this shorter. ${ONLY}`;
    case "clearer":
      return `Make this clearer, and keep what it says. ${ONLY}`;
    case "translate":
      return `Translate this to ${ask.language}. ${ONLY}`;
    case "explain":
      return EXPLAIN;
    case "related":
      return RELATED;
    case "skill":
      return `Use the skill [[${ask.skill.title}]] on this text.`;
    case "own":
      return null;
  }
}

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
  if (ask.kind === "skill") {
    const skill = useWorkspace.getState().notes.find((n) => n.path === ask.skill.path);
    if (skill) chat.addChip(id, noteChip(skill));
  }
  openChat();
  // The chip says what was asked about; the page's toolbar for selected text goes, so that the page can be read.
  const { state } = editor.view;
  editor.view.dispatch(state.tr.setSelection(TextSelection.near(state.selection.$to, -1)));
  const words = wordsOf(ask);
  if (!words) return false;
  if (useChat.getState().providers === null) await useChat.getState().loadProviders();
  const thread = useChat.getState().threads[id];
  if (thread && chatModelFor(thread, useChat.getState().providers) && (await useChat.getState().send(id, words))) return true;
  // Nothing could answer: the question waits in the box, and the chat says what is missing.
  giveBack(id, words);
  return false;
}
