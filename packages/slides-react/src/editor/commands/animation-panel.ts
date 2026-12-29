import { copyForDeck, openFor, pickedAnimation } from "../animation/model.ts";
import type { Command } from "./types.ts";

/** What can be done with the picked animation: its code, a film of it, and a file of its own for this deck. */
export const panelAnimationCommands: Command[] = [
  {
    id: "edit.animation-code",
    label: "Edit the code",
    icon: "code",
    enabled: (state, _ui, host) => host.animations?.change !== undefined && pickedAnimation(state) !== undefined,
    run: ({ session, ui }) => {
      const picked = pickedAnimation(session.state);
      if (picked) openFor(ui, "animation-code", picked);
    },
  },
  {
    id: "animation.film",
    label: "Save as a film…",
    icon: "film",
    enabled: (state, _ui, host) => host.animations !== undefined && pickedAnimation(state) !== undefined,
    run: ({ session, ui }) => {
      const picked = pickedAnimation(session.state);
      if (picked) openFor(ui, "animation-film", picked);
    },
  },
  {
    id: "animation.copy",
    label: "Make a copy for this deck",
    icon: "copy",
    enabled: (state, _ui, host) => host.animations?.create !== undefined && pickedAnimation(state) !== undefined,
    run: async ({ session }) => {
      const picked = pickedAnimation(session.state);
      if (picked) await copyForDeck(session, picked);
    },
  },
];
