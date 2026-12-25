// The page an animation's program runs in, inside the app: it comes from the app's closed scheme under a secret made for this one
// frame, as a code picture's does, because the window's own policy lets no script run that is written into a page. In a browser the
// package writes the page into the frame itself.

import { setFrameSource } from "@kasten-slides/animation/frame-source";
import { isTauri } from "@tauri-apps/api/core";

import { tauriGeneratorBackend } from "../slides/generator/backend";
import { GENERATOR_ID } from "../slides/generator/types";
import { frameUrl } from "../smart/urls";

if (isTauri()) {
  setFrameSource((frame) => {
    let ended = false;
    let secret: string | null = null;
    // A frame that cannot be closed is let go of when the app ends.
    const end = (it: string) => void tauriGeneratorBackend.closeFrame(it).catch(() => {});
    tauriGeneratorBackend.openFrame().then(
      (made) => {
        if (ended) return end(made);
        secret = made;
        frame.src = frameUrl(made, GENERATOR_ID, "animation.html");
      },
      // The player says so itself when nothing answers.
      () => {},
    );
    return () => {
      ended = true;
      if (secret) end(secret);
    };
  });
}
