// When the example's decks were last edited, and which of them was left in
// the middle. A deck's file does not say when it was written, so it stands
// here, around the day the example is written for (example-days.ts); the
// deck in hand is the one on top, and the others go back over some weeks.

import { EXAMPLE_DAY, moveDays } from "./example-days";

const ROOM = "projects/reading-room/decks";

const WRITTEN: Readonly<Record<string, string>> = {
  [`${ROOM}/the-opening-evening.deck`]: "2026-10-06T18:20:00",
  "library/how-streets-were-lit.deck": "2026-10-05T21:10:00",
  "library/do-seedlings-lean-to-the-light.deck": "2026-10-02T16:45:00",
  [`${ROOM}/a-reading-room-for-the-hall.deck`]: "2026-09-30T19:05:00",
  "library/the-sky-in-one-night.deck": "2026-09-24T22:30:00",
  "library/why-bread-rises.deck": "2026-09-19T11:15:00",
  "library/a-short-history-of-the-pencil.deck": "2026-09-08T08:40:00",
  "library/a-walk-along-the-old-line.deck": "2026-08-27T17:55:00",
};

/** The deck that was left at a slide in the middle, and that slide. */
export const LEFT_AT = { path: "library/how-streets-were-lit.deck", slide: "s-kwpejw72", at: 7 } as const;

/** When each of the example's decks was last edited, with `today` as the day the example is opened on. */
export function sampleDeckTimes(today: string, base = EXAMPLE_DAY): Record<string, number> {
  const moved = moveDays({ times: JSON.stringify(WRITTEN) }, today, base)["times"]!;
  return Object.fromEntries(Object.entries(JSON.parse(moved) as Record<string, string>).map(([path, at]) => [path, Date.parse(at)]));
}
