// What still stands between a deck and its talk: what "Before you present" finds in it, the slides without notes, and how long it takes. The
// deck is opened in memory and looked at by the editor's own check, which works in small steps while the window is at rest; then it is let go.

import type { Deck } from "@kasten-slides/wasm";

import type { VaultClient } from "../../../lib/vault/types";
import { rehearsalStore } from "../rehearse/store";
import type { Checked } from "./checked";
import { aboutHowLong, beforeOf, lastRunFor, markOf, openDeck, revisionOf, rowsOf } from "./open-deck";

/** The list is whole when nothing new was found for so long after every slide was looked at: its pictures are asked for after that. */
const QUIET_MS = 1500;
/** A picture that never answers does not hold back the rest. */
const LONGEST_MS = 20_000;

/** The slides shown that have no notes, in words; null when every one has some. */
export function withoutNotes(deck: Pick<Deck, "slides">): string | null {
  const shown = deck.slides.filter((slide) => !slide.hidden);
  const bare = shown.filter((slide) => !slide.notes?.trim()).length;
  if (bare === 0) return null;
  if (bare === shown.length) return "No slide has notes";
  return bare === 1 ? "1 slide without notes" : `${bare} slides without notes`;
}

/** Looks a deck through. `signal` ends it early, with an error. */
export async function checkDeck(client: VaultClient, path: string, signal: AbortSignal): Promise<Omit<Checked, "of">> {
  const session = await openDeck(client, path);
  try {
    signal.throwIfAborted();
    const list = beforeOf(session);
    const letGo = list.retain();
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let longest: ReturnType<typeof setTimeout> | undefined;
    let stop = () => {};
    try {
      await new Promise<void>((resolve, reject) => {
        const wait = () => {
          clearTimeout(quiet);
          if (list.getSnapshot().looked) quiet = setTimeout(resolve, QUIET_MS);
        };
        const ended = () => reject(signal.reason as Error);
        const unsubscribe = list.subscribe(wait);
        signal.addEventListener("abort", ended, { once: true });
        stop = () => {
          unsubscribe();
          signal.removeEventListener("abort", ended);
        };
        longest = setTimeout(() => (list.getSnapshot().looked ? resolve() : reject(new Error("the slides took too long to look at"))), LONGEST_MS);
        wait();
      });
    } finally {
      clearTimeout(quiet);
      clearTimeout(longest);
      stop();
      letGo();
    }
    const { deck } = session;
    // Without its rehearsals the length goes by the notes.
    const runs = await rehearsalStore().list(deck.id).catch(() => []);
    const notes = withoutNotes(deck);
    const found = rowsOf(list.getSnapshot().findings).filter((row) => row.state !== "ok");
    // What the audience will see go wrong comes before what is worth a look.
    found.sort((a, b) => Number(b.state === "red") - Number(a.state === "red"));
    const about = aboutHowLong(deck, lastRunFor(runs, revisionOf(deck)));
    return { found: [...(notes ? [notes] : []), ...found.map((row) => row.words)], takes: about?.minutes ?? null, mark: await markOf(deck) };
  } finally {
    await session.dispose();
  }
}
