import type { Command } from "../commands/types.ts";

/** Make the deck match: the fonts, sizes and colours that step out of the deck's look, in one list. */
export const matchCommands: Command[] = [
  {
    id: "deck.match-look",
    label: "Make the deck match…",
    icon: "paint-bucket",
    run: ({ session, ui }) => {
      // Words still open for typing are part of the deck that is looked through, and a box that is open would write its old look back.
      session.commitOpen();
      session.stopEditing();
      ui.openDialog("match-look");
    },
  },
];
