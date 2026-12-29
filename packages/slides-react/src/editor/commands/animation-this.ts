// "Animate this…": an animation of what is picked, written by the host's assistant. The dialog asks how it should move; the things that
// are picked stay on the slide until the person keeps the animation.

import { kindOf } from "../animation/animate-kinds.ts";
import { selectedElements } from "../session/scope.ts";
import type { Command } from "./types.ts";

export const animateThisCommands: Command[] = [
  {
    id: "animation.animate-this",
    label: "Animate this…",
    icon: "wand-sparkles",
    enabled: (state, _ui, host) => host.animations?.ask !== undefined && kindOf(selectedElements(state)) !== null,
    run: ({ ui }) => ui.openDialog("animate-this"),
  },
];
