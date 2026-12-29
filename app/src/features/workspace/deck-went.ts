// Where decks went that were moved while the app runs. The editor of a moved deck closes a moment after the move, and what it still has to
// write goes to where the deck is now (with-saves.ts).

/** The moves remembered; the oldest is forgotten past this. */
const MOST = 100;

const went = new Map<string, string>();

/** Notes that the deck at `from` is at `to` now. */
export function deckWent(from: string, to: string): void {
  went.delete(from);
  // It is back where it was, or in the place of one that left.
  went.delete(to);
  went.set(from, to);
  while (went.size > MOST) went.delete(went.keys().next().value as string);
}

/** Where the deck that was at `path` is now: there still, unless it was moved. */
export function deckNow(path: string): string {
  let at = path;
  // As many steps as there are moves at most, whatever they are.
  for (let n = 0; n < MOST; n++) {
    const next = went.get(at);
    if (next === undefined) break;
    at = next;
  }
  return at;
}
