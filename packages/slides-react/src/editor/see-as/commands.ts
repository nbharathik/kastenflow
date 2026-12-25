import type { Command } from "../commands/types.ts";
import { LOOKS } from "./looks.ts";

/** View, See it as: each look on, or off again. The slide is on the canvas, so that is what is shown. */
export const seeAsCommands: Command[] = LOOKS.map(({ look, name }) => ({
  id: `view.see-${look}`,
  label: name,
  checked: (_, ui) => ui.seeAs === look,
  run: ({ session, ui }) => {
    const on = ui.state.seeAs !== look;
    if (on) ui.setView("edit");
    ui.setSeeAs(on ? look : null, session.deck.size.w);
  },
}));
