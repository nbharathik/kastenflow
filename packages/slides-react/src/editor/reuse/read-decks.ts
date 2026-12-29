// The other decks, read a few at a time and shown as they come. A deck that was read is kept for as long as the window is open and read
// again only when it was changed. The work on each is cut in short pieces, so that typing does not wait for it.

import { type Deck, supportedFormatVersion } from "@kasten-slides/wasm";
import { useCallback, useEffect, useState } from "react";

import type { DeckInfo } from "../decks-host.ts";
import { readDeck } from "../dialogs/import-layouts.ts";
import type { SlidesHost } from "../host.ts";
import { type DeckOfSlides, indexSlide, recentFirst } from "./find.ts";

/** How many decks are asked for at once. */
const AT_ONCE = 3;
/** How long a piece of work may take before the window has its turn, in milliseconds. */
const PIECE = 12;
/** How long decks that were read are gathered before they are shown, so that a hundred small ones do not draw the list a hundred times. */
const GATHER = 80;

const turn = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** The decks read in this window, by where they are kept and their id. */
const kept = new Map<string, DeckOfSlides>();

/** Forgets every deck; for tests. */
export const forgetDecks = (): void => kept.clear();

/**
 * The deck in the text of a `.deck` file. A file of a version this build knows holds the deck as the engine would give it, and the
 * browser reads that several times quicker than the engine does; anything else is the engine's to read, or to refuse.
 */
function deckOf(text: string): Deck {
  const found = JSON.parse(text) as Partial<Deck> | null;
  const known = found?.format === "kasten-deck" && typeof found.formatVersion === "number" && found.formatVersion >= 1 && found.formatVersion <= supportedFormatVersion();
  const whole = Array.isArray(found?.slides) && Array.isArray(found.theme?.layouts) && Number(found.size?.w) > 0 && Number(found.size?.h) > 0 && found.present !== undefined;
  return known && whole ? (found as Deck) : readDeck(text);
}

/** Reads one deck and makes its slides ready to be found, a few at a time. */
async function readOne(info: DeckInfo, read: (id: string) => Promise<string>, live: () => boolean): Promise<DeckOfSlides | null> {
  const text = await read(info.id);
  // Decks that arrive together are taken in one by one, with a turn for the window between them.
  await turn();
  if (!live()) return null;
  const made: DeckOfSlides = { info, deck: deckOf(text), slides: [] };
  let since = performance.now();
  const take = async (slides: readonly Deck["slides"][number][], archived: boolean): Promise<void> => {
    for (const [i, slide] of slides.entries()) {
      if (performance.now() - since > PIECE) {
        await turn();
        since = performance.now();
      }
      made.slides.push(indexSlide(made, slide, i + 1, archived));
    }
  };
  await take(made.deck.slides, false);
  await take((made.deck.archive ?? []).map((entry) => entry.slide), true);
  return made;
}

/**
 * Reads the host's other decks, the ones changed last first, and hands each over as it is ready. A deck that cannot be read is left out.
 * `live` says whether anybody still waits for them. It fails only when the host cannot list its decks.
 */
export async function readDecks(host: Pick<SlidesHost, "decks" | "deckPath" | "recoveryName">, onDeck: (deck: DeckOfSlides) => void, live: () => boolean = () => true): Promise<void> {
  const { decks } = host;
  if (!decks) return;
  const waiting = (await decks.list()).filter((info) => info.id !== host.deckPath).sort(recentFirst);
  const work = async (): Promise<void> => {
    for (let info = waiting.shift(); info && live(); info = waiting.shift()) {
      const key = `${host.recoveryName ?? ""}\n${info.id}`;
      const before = kept.get(key);
      // Without a time there is no telling whether it was changed, so it is read again.
      if (before && info.modified !== undefined && before.info.modified === info.modified) {
        onDeck(before);
        continue;
      }
      try {
        const made = await readOne(info, (id) => decks.read(id), live);
        if (!made) return;
        kept.set(key, made);
        onDeck(made);
      } catch {
        // One broken or vanished file does not stand in the way of the others: its slides are not offered.
        kept.delete(key);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
}

export interface OtherDecks {
  decks: readonly DeckOfSlides[];
  state: "loading" | "ready" | "failed";
  /** Lists and reads them again, after the list could not be had. */
  retry(): void;
}

/** The host's other decks for as long as a view shows them, more of them as they are read. */
export function useOtherDecks(host: SlidesHost): OtherDecks {
  const [decks, setDecks] = useState<readonly DeckOfSlides[]>([]);
  const [state, setState] = useState<OtherDecks["state"]>("loading");
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const found: DeckOfSlides[] = [];
    const show = (): void => {
      clearTimeout(timer);
      timer = undefined;
      if (live) setDecks([...found]);
    };
    readDecks(
      host,
      (deck) => {
        found.push(deck);
        timer ??= setTimeout(show, GATHER);
      },
      () => live,
    ).then(
      () => {
        show();
        if (live) setState("ready");
      },
      () => live && setState("failed"),
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [host, round]);
  const retry = useCallback(() => {
    setState("loading");
    setRound((now) => now + 1);
  }, []);
  return { decks, state, retry };
}
