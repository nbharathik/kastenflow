// What an agent asks of the window for animations: run one out of sight and say what there is to see and to put right, and draw those it
// wrote while the app was closed. Only the ears are here; what runs an animation loads when it is asked for.

import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";

import { inTauri } from "../../lib/api";
import type { VaultClient } from "../../lib/vault/types";
import type { CheckJob } from "./answer";

/** The event the app asks for an animation to be looked at with. */
export const CHECK_EVENT = "kasten://look-at-animation";

/** Answers the app's requests to look at an animation, for as long as the window is there. */
export function useCheckAnimationsForAgents(): void {
  useEffect(() => {
    if (!inTauri()) return;
    let gone = false;
    let stop: (() => void) | undefined;
    const answer = (job: CheckJob) =>
      import("./answer").then(
        (heavy) => heavy.answerCheckJob(job),
        // The agent hears that nobody answered in time.
        () => {},
      );
    void listen<CheckJob>(CHECK_EVENT, (event) => void answer(event.payload)).then((unlisten) => (gone ? unlisten() : (stop = unlisten)));
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
}

/** Draws what agents of this computer wrote while the app was closed, when the window has nothing else to do. */
export function drawForAgents(client: VaultClient): void {
  if (!inTauri()) return;
  const draw = () =>
    void client
      .animationsToDraw()
      .then(async (paths) => {
        if (paths.length > 0) await (await import("./draw")).drawPaths(client, paths);
      })
      // They keep the plain picture they have, and are told again at the next start.
      .catch(() => {});
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(draw, { timeout: 10_000 });
  else setTimeout(draw, 3000);
}
