import { pickedAnimation } from "../animation/model.ts";
import { playInPlace } from "../animation/play/start.ts";
import type { Command } from "./types.ts";

/** Living animations: put one on the slide, and play the selected one where it stands. */
export const insertAnimationCommands: Command[] = [
  {
    id: "insert.animation",
    label: "Animation…",
    icon: "play",
    enabled: (_state, _ui, host) => host.animations?.create !== undefined,
    run: ({ ui }) => ui.openDialog("animation"),
  },
  {
    id: "animation.play",
    label: "Play here",
    icon: "play",
    enabled: (state, _ui, host) => host.animations !== undefined && pickedAnimation(state) !== undefined,
    run: async ({ session }) => {
      const picked = pickedAnimation(session.state);
      if (picked) await playInPlace(session, picked.element, { asked: true });
    },
  },
];
