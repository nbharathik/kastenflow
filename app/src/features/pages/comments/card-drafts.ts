// Words begun in a comment's card and not sent: kept while the window is open,
// for when the card is opened again. Each is known by its page and by what it
// was going to be (an answer to a comment, a correction, a new comment).

const drafts = new Map<string, string>();

export const draftKey = (page: string, what: "new" | `answer:${string}` | `correct:${string}`): string => `${page}\n${what}`;
export const draftOf = (key: string): string | undefined => drafts.get(key);

export function keepDraft(key: string, words: string | null): void {
  if (words) drafts.set(key, words);
  else drafts.delete(key);
}
