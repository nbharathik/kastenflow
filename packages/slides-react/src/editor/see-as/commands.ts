// The commands of "See it as…" in the View menu: the slide as it is, and as others will see it.

import type { Command } from "../commands/types.ts";
import { LOOKS, seeAs, seenAs } from "./see-as.ts";

const AS_IT_IS = "view.see-as.normal";

export const seeAsCommands: Command[] = [
  { id: AS_IT_IS, label: "As it is", icon: "eye", run: ({ session, ui }) => seeAs(ui, null, session.deck.size.w) },
  ...LOOKS.map(
    (look): Command => ({
      id: `view.see-as.${look.name}`,
      label: `See it ${look.label.charAt(0).toLowerCase()}${look.label.slice(1)}`,
      icon: "eye",
      run: ({ session, ui }) => seeAs(ui, seenAs(ui) === look.name ? null : look.name, session.deck.size.w),
    }),
  ),
];
