// How long a talk is meant to take, in minutes: set by the person presenting, for this deck, and kept on this computer beside its
// rehearsals (never in the deck). With none set there is none, and nothing asks for one.

const KEY = "ks-talk-minutes:";

/** The lengths offered. */
export const LENGTHS = [5, 10, 15, 20, 30, 45, 60] as const;
export const LONGEST = 600;

export function talkMinutes(deckId: string): number | null {
  try {
    const kept = Number(localStorage.getItem(KEY + deckId));
    return Number.isInteger(kept) && kept >= 1 && kept <= LONGEST ? kept : null;
  } catch {
    return null;
  }
}

export function keepTalkMinutes(deckId: string, minutes: number | null): void {
  try {
    if (minutes === null) localStorage.removeItem(KEY + deckId);
    else localStorage.setItem(KEY + deckId, String(minutes));
  } catch {
    // It holds for this window and is only not kept.
  }
}
