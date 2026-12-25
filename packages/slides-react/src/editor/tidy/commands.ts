import type { Command } from "../commands/types.ts";
import { selectedElements } from "../session/scope.ts";
import { tidiable, tidyPicked } from "./pieces.ts";

/** Tidy up: what is picked goes into a straight row, column or grid with even gaps, as one step of undo. */
export const tidyCommands: Command[] = [
  {
    id: "arrange.tidy",
    label: "Tidy up",
    icon: "layout-dashboard",
    keys: ["Mod+Alt+T"],
    scope: "canvas",
    enabled: (s) => s.selection.length > 1 && tidiable(selectedElements(s)).length > 1,
    run: ({ session }) => {
      const tidied = tidyPicked(session);
      if (!tidied) session.host.notify?.("There is no room to put these in a row, a column or a grid.");
      else if (tidied.items.length === 0) session.host.notify?.("Already tidy.");
      else session.glide(() => session.elements.transform(tidied.items));
    },
  },
];
