// "Write a summary" of a review: one request, without tools, to the model
// the person set up, by the same way the page editor asks. It holds the
// review's own text and nothing else, and is made only when pressed. Loaded
// on that press, so opening a review loads no chat code.

import { modelFor } from "../chat/prefs";
import { useChat } from "../chat/store";

export { openProviders } from "../chat/actions";

/** The most of a review that is read (what the backend sends of a selection). */
export const MOST_CHARS = 24_000;

const INSTRUCTION =
  "Sum up this review in 3 to 5 plain sentences, for the person whose review it is: what moved forward, what was finished and what is still open. " +
  "Say only what the text says. Write one paragraph, with no heading, list, link or advice, in the language of the text.";

export type Summed =
  | { kind: "done"; text: string; note: string | null }
  | { kind: "stopped" }
  /** No provider is set up: nothing was sent. */
  | { kind: "setup" }
  | { kind: "failed"; reason: string };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
let runs = 0;

/** What is sent of a review: its text without what is hidden from AI, and the pages the text names. */
export interface Sendable {
  markdown: string;
  from: string[];
}

/** Asks once for a summary of `markdown`. Aborting `signal` stops the answer; what had come of it is dropped. */
export async function summarise(title: string, { markdown, from }: Sendable, signal: AbortSignal): Promise<Summed> {
  const stopped = () => signal.aborted;
  try {
    if (!markdown.trim()) return { kind: "failed", reason: "There is nothing in this review to sum up yet." };
    const client = useChat.getState().ensure();
    // The providers load when the chat first draws, which may not have happened yet.
    if (useChat.getState().providers === null) await useChat.getState().loadProviders();
    if (stopped()) return { kind: "stopped" };
    const { providers } = useChat.getState();
    if (providers === null) return { kind: "failed", reason: "The AI set up in Settings could not be read. Try again." };
    const model = modelFor({ provider: null, model: null }, providers);
    if (!model) return { kind: "setup" };

    const id = `review-summary-${Date.now().toString(36)}-${++runs}`;
    // A stop that does not arrive leaves an answer nobody waits for: it is dropped below all the same.
    const stop = () => void client.stopWrite(id).catch(() => {});
    signal.addEventListener("abort", stop, { once: true });
    try {
      const answer = await client.write({ id, provider: model.provider, model: model.model, action: "ask", instruction: INSTRUCTION, title, from, selection: markdown, before: "", after: "" }, () => {});
      if (stopped() || answer.stopped) return { kind: "stopped" };
      const text = answer.text.trim();
      if (!text) return { kind: "failed", reason: "The model answered with nothing. Try again." };
      const cut = markdown.length > MOST_CHARS ? "This review is long, so only its first part was read." : null;
      return { kind: "done", text, note: answer.note ?? cut };
    } finally {
      signal.removeEventListener("abort", stop);
    }
  } catch (err) {
    return stopped() ? { kind: "stopped" } : { kind: "failed", reason: message(err) };
  }
}
