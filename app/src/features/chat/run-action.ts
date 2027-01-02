// An AI action in the chat: a new chat in the dock grounded in `chips` (the PDF
// pages or the highlight the action is about, or the page an action that
// proposes a change works on). One that only answers ("Explain") is asked at
// once. One that makes or changes something stands ready in the message box
// (ready-action.ts) and waits for the person: they add their own words, or send
// it as it is. The answer, and whatever follows it, are the chat's: a chat
// previews its changes, so what is changed waits as staged changes to review.

import { useWorkspace } from "../workspace/store";
import { loadHidden, useHiddenStore } from "../hidden-from-ai/store";
import { openChat } from "./frame";
import { notSent } from "./hidden-chips";
import { prefillMessage } from "./message-drafts";
import { ADD_WORDS, makeReady } from "./ready-action";
import { fieldsFor } from "./saved-actions/dialogs";
import { useChat } from "./store";
import type { Chip } from "./thread";

/** The most of a passage that goes into the message. */
const PASSAGE_MOST = 1_200;

/** `passage` as a quotation, cut when long. */
const quoted = (passage: string) =>
  (passage.length > PASSAGE_MOST ? `${passage.slice(0, PASSAGE_MOST).trimEnd()}…` : passage)
    .split("\n")
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");

interface How {
  /** What the empty message box asks for, where an action waits for the person's words. */
  ask?: string;
  /** The person has said what they want already, in the passage: it is asked at once. */
  said?: boolean;
}

/** Whether the action was found and the chat started. Without a provider to
 * ask, the chat opens with what the action says in its message box. The
 * passage the action is about, when there is one, goes with its words. */
export async function runInChat(slug: string, chips: Chip[], passage = "", { ask = ADD_WORDS, said = false }: How = {}): Promise<boolean> {
  const chat = useChat.getState();
  const action = (await chat.ensure().aiActions().catch(() => null))?.actions.find((a) => a.slug === slug);
  if (!action) {
    useWorkspace.getState().toast(`There is no AI action called “${slug}”`);
    return false;
  }
  if (passage.trim()) {
    // The words of the message hold the passage, so it cannot be left out of it.
    await loadHidden();
    if (chips.some((chip) => notSent(chip, useHiddenStore.getState().paths))) {
      useWorkspace.getState().toast("This page is hidden from AI, so nothing was sent");
      return false;
    }
  }
  const asked = await fieldsFor(action);
  if (asked === null) return false;
  const words = passage.trim() ? `${asked}\n\nThe passage I mean:\n\n${quoted(passage.trim())}` : asked;
  // The words quote the passage: they say where it is from, so nothing of a page hidden from AI goes. One nobody can place is said to be so.
  const from = passage.trim() ? (chips.length > 0 ? chips.flatMap((chip) => chip.ref.slice(0, 1)) : [""]) : [];
  const id = chat.start({ context: chips, open: true, follow: false });
  const waits = action.writes === "propose" && !said;
  if (waits) makeReady(id, { title: action.title, words, ask, from });
  openChat();
  if (useChat.getState().providers === null) await useChat.getState().loadProviders();
  if (!waits && !(await useChat.getState().send(id, words, [], from))) prefillMessage(id, words);
  return true;
}
