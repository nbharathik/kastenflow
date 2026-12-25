// The quiet mark after a terminal's name in its tab: a dot while its program
// runs, a ring once it ended.

import "./tab-mark.css";

import type { Place } from "../workspace/layout";
import { idIn, isLive, useTerminals } from "./store";

export function TabMark({ place }: { place: Place }) {
  const id = idIn(place);
  const phase = useTerminals((s) => (id === null ? undefined : s.of[id]?.phase));
  if (!phase || phase === "failed") return null;
  const live = isLive({ phase });
  return <span role="img" aria-label={live ? "running" : "ended"} className="kasten-term-mark" data-live={live || undefined} />;
}
