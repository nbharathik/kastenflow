// Asking the agent that suggested a change for another one: in the chat it was
// made in when that is known, else in a new chat with the message ready to
// send. The change stays in the page until the new one comes, and then makes
// room for it.

import { useShell } from "../../lib/store";
import { useReview } from "../review/store";
import { nowAt } from "../workspace/drafts";
import { useWorkspace } from "../workspace/store";
import { leaveOut, leaveOutApart, type Picked } from "./decide";
import { wordsOf } from "./fit";
import type { Suggestion } from "./store";

/** The most of a change's words that go into the message. */
const MOST = 1_200;

const quoted = (words: string) =>
  (words.length > MOST ? `${words.slice(0, MOST).trimEnd()}…` : words)
    .split("\n")
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");

function wishFor(title: string, { change, was }: Picked, wish: string): string {
  const { before, after } = wordsOf(was, change);
  const now = before ? `The page says now:\n\n${quoted(before)}\n\n` : "";
  const theirs = after ? `You suggested:\n\n${quoted(after)}` : "You suggested taking that out.";
  return `About your change to the page “${title}”.\n\n${now}${theirs}\n\nMake it like this instead: ${wish.trim()}\n\nRead the page again first, change only this part, and suggest it as a change to the page.`;
}

const againFor = (title: string, apart: number) =>
  `The page “${title}” changed after you read it, so ${apart} of your changes no longer ${apart === 1 ? "fits" : "fit"}. Read it again and suggest only those again, as a change to the page.`;

/** Sends the person's wish for one change. */
export const askToChange = (one: Suggestion, picked: Picked, wish: string) => ask(one, (title) => wishFor(title, picked, wish), () => leaveOut(one.id, picked, picked.was.before));

/** Asks for the changes again that no longer fit; the ones that do go on waiting. */
export const askAgain = (one: Suggestion, apart: number) => ask(one, (title) => againFor(title, apart), () => leaveOutApart(one.id));

async function ask(one: Suggestion, words: (title: string) => string, makeRoom: () => Promise<boolean>): Promise<void> {
  const [{ useChat }, { noteChip }, { prefillMessage }] = await Promise.all([import("../chat/store"), import("../chat/context"), import("../chat/message-drafts")]);
  const note = useWorkspace.getState().notes.find((n) => n.path === nowAt(one.path));
  const text = words(note?.title ?? one.proposal?.target?.title ?? "this page");
  const session = one.proposal?.session;
  const thread = session ? Object.values(useChat.getState().threads).find((t) => t.session === session) : undefined;
  whenNewer(one, makeRoom);
  if (!thread) {
    const id = useChat.getState().start({ context: note ? [noteChip(note)] : [], open: true, follow: false });
    prefillMessage(id, text);
    useShell.getState().toggleChat(true);
    return;
  }
  useChat.getState().open(thread.id);
  useShell.getState().toggleChat(true);
  if (!(await useChat.getState().send(thread.id, text))) {
    const { giveBack } = await import("../chat/message-drafts");
    giveBack(thread.id, text);
  }
}

const asked = new Map<string, () => void>();

/** Once a newer proposal of the same agent for the same page is there, the old change goes, with a way back. */
function whenNewer(one: Suggestion, makeRoom: () => Promise<boolean>): void {
  asked.get(one.id)?.();
  const known = new Set(useReview.getState().proposals.map((p) => p.id));
  const stop = useReview.subscribe(({ proposals }) => {
    if (!proposals.some((p) => !known.has(p.id) && p.client === one.client && p.target && nowAt(p.target.path) === nowAt(one.path))) return;
    stop();
    asked.delete(one.id);
    void makeRoom();
  });
  asked.set(one.id, stop);
}
