// What each thread's message box held when it was left, and ways to put words
// in a thread's box from outside it: before it is shown (a chat opened from an
// answer), or while it is (a message that did not go after all).

/** The unsent words of each thread, by thread. */
export const drafts = new Map<string, string>();

/** The box of the thread named in the event's detail listens for this: its words were changed from outside it. */
export const DRAFT_CHANGED = "kasten:chat-draft-changed";

/** Puts `text` in the message box the thread will show. */
export function prefillMessage(thread: string, text: string): void {
  if (text) drafts.set(thread, text);
  else drafts.delete(thread);
}

/** Puts words that were not sent back in the thread's message box, before what has been typed there since. Words that are
 * back already are not put in twice: the end of a turn and the box that sent them can both find out. */
export function giveBack(thread: string, text: string): void {
  const typed = drafts.get(thread) ?? "";
  if (`\n\n${typed}\n\n`.includes(`\n\n${text}\n\n`)) return;
  drafts.set(thread, typed.trim() ? `${text}\n\n${typed}` : text);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<string>(DRAFT_CHANGED, { detail: thread }));
}
