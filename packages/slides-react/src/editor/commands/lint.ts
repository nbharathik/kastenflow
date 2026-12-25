// Commands for lint: the Lint dialog and the panel to look at before a talk, from the Tools menu, and the badges on the filmstrip, from the View menu.
// Lint speaks only when asked: the badges are off until the person turns them on, and presenting waits for no check.

import type { Command } from "./types.ts";

export const lintCommands: Command[] = [
  {
    id: "lint.open",
    label: "Lint",
    icon: "circle-check",
    run: ({ ui }) => ui.openDialog("lint"),
  },
  {
    // The panel that lists what stands between the deck and a talk, and follows the deck while it is open.
    id: "lint.present",
    label: "Check before presenting…",
    icon: "presentation",
    run: ({ ui }) => ui.openPanel("before"),
  },
  {
    id: "lint.badges",
    label: "Lint badges",
    icon: "triangle-alert",
    checked: (_, ui) => ui.lintBadges,
    run: ({ ui }) => ui.toggleLintBadges(),
  },
];
