// How long a deck's talk is: what the last rehearsal took, or else what its notes are worth, by the rule the editor itself goes by.

import { aboutHowLong, lastRunFor, revisionOf } from "@kasten-slides/react/slide-view";
import type { Deck } from "@kasten-slides/wasm";
import { useEffect, useMemo, useState } from "react";

import { setCapped } from "../../../lib/lru";
import { whenIdle } from "../../../lib/idle";
import { useShowsOver } from "./deck-show";

type Runs = Awaited<ReturnType<ReturnType<typeof import("../rehearse/store").rehearsalStore>["list"]>>;

/** The kept rehearsals of each deck, by its id, as they were after so many shows. */
const runs = new Map<string, { shows: number; list: Runs }>();
const MOST = 300;

/** The words for a card, "18 min"; null while the deck says nothing of its length. */
export function useMinutes(deck: Deck | null): string | null {
  const shows = useShowsOver((s) => s.count);
  const [, setSeen] = useState(0);
  const id = deck?.id;
  const known = id === undefined ? undefined : runs.get(id);
  useEffect(() => {
    if (id === undefined || runs.get(id)?.shows === shows) return;
    let live = true;
    const stop = whenIdle(() => {
      import("../rehearse/store")
        .then(({ rehearsalStore }) => rehearsalStore().list(id))
        .then(
          (list) => {
            setCapped(runs, id, { shows, list }, MOST);
            if (live) setSeen((n) => n + 1);
          },
          () => {
            // Without its rehearsals a deck goes by its notes.
          },
        );
    });
    return () => {
      live = false;
      stop();
    };
  }, [id, shows]);
  return useMemo(() => {
    if (!deck?.present || !Array.isArray(deck.slides)) return null;
    const about = aboutHowLong(deck, known && known.list.length > 0 ? lastRunFor(known.list, revisionOf(deck)) : undefined);
    return about && `${about.minutes} min`;
  }, [deck, known]);
}
