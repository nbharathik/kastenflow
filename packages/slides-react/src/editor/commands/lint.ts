// Commands for lint: the Lint dialog and the check before a talk, from the Tools menu, and the badges on the filmstrip, from the View menu.
// Lint speaks only when asked: the badges are off until the person turns them on, and presenting waits for no check.

import { checkShow } from "../preflight/gate.ts";
import type { Command } from "./types.ts";

export const lintCommands: Command[] = [
  {
    id: "lint.open",
    label: "Lint",
    icon: "circle-check",
    run: ({ ui }) => ui.openDialog("lint"),
  },
  {
    // The pictures and pages a talk needs, and the web addresses if asked.
    id: "lint.present",
    label: "Check before presenting…",
    icon: "presentation",
    run: ({ session, ui }) => void checkShow(session, ui),
  },
  {
    id: "lint.badges",
    label: "Lint badges",
    icon: "triangle-alert",
    checked: (_, ui) => ui.lintBadges,
    run: ({ ui }) => ui.toggleLintBadges(),
  },
];
