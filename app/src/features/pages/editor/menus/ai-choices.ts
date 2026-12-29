// The AI actions that work on a page, as rows of the "/" menu under "AI": the
// app's own and those kept in the vault. They are read as the menu opens.

import type { AiAction } from "../../../chat/types";
import { ICONS } from "../../../../ui/icons";
import { actionCatalog, runnable } from "../ai/ask-here";
import type { Choice } from "./catalog";

let actions: readonly AiAction[] = [];

/** Reads them again; whether any came, went or changed. */
export async function readActions(): Promise<boolean> {
  const { actions: now } = await actionCatalog();
  const same = JSON.stringify(now) === JSON.stringify(actions);
  actions = now;
  return !same;
}

const choice = (action: AiAction): Choice => ({
  key: `ai-action:${action.slug}`,
  label: action.title,
  icon: `icon:${action.icon in ICONS ? action.icon : "sparkle"}`,
  description: action.instruction.length > 90 ? `${action.instruction.slice(0, 89).trimEnd()}…` : action.instruction,
  keywords: ["ai", "action"],
  section: "AI",
  action: { type: "ai-action", action },
});

/** The menu's rows with the actions after the other AI rows. */
export function withActions(choices: Choice[], project: boolean): Choice[] {
  const at = choices.findLastIndex((one) => one.action.type === "ai") + 1;
  const found = actions.filter((action) => runnable(action, { selection: false, project })).map(choice);
  return [...choices.slice(0, at), ...found, ...choices.slice(at)];
}
