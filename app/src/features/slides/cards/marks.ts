// What is worth a word under a deck's name: it is on the web, an agent changed it today, the day its talk is given.

import { useEffect } from "react";

import { whenIdle } from "../../../lib/idle";
import { useAgentsNow } from "../../agents/now";
import { nameOf } from "../../agents/view/words";
import { itemAt, usePublish } from "../../publish/request";

/** The words, most lasting first. `given` is what another part says of the day: "talk given on 12 December". */
export function useMarks(path: string, given?: string): string[] {
  const web = usePublish((s) => itemAt(s.published, path) !== undefined);
  const agent = useAgentsNow((s) => s.now?.agents.find((one) => !one.undone && one.pages.includes(path))?.client ?? null);
  return [web && "On the web", agent !== null && `changed by ${nameOf(agent)}`, given].filter((word): word is string => Boolean(word));
}

/** Asks once who was at work today, when the page has nothing else to do; the Agents view asks more often. */
export function useAgentsAsked(): void {
  useEffect(() => {
    const stop = whenIdle(() => void useAgentsNow.getState().refresh());
    return stop;
  }, []);
}
