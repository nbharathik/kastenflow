// The rows of "See it as…", for the View menu and the accessibility panel.

import type { CommandContext } from "../commands/index.ts";
import { type Row, commandItem } from "../menus/build.ts";
import { LOOKS, seenAs } from "./see-as.ts";

export function seeAsItems(ctx: CommandContext): Row[] {
  const now = seenAs(ctx.ui);
  return [
    commandItem("view.see-as.normal", ctx, { icon: null, checked: now === null }),
    ...LOOKS.map((look) => commandItem(`view.see-as.${look.name}`, ctx, { label: look.label, icon: null, checked: now === look.name })),
  ];
}
