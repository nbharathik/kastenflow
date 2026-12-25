// The find bar and the AI panel of a page: their code loads when they are
// first opened, or ahead of that while the window rests. In the moment before
// they are here, what is typed must not go into the page.

import "./find/find-dock.css";

import { useEffect, useRef } from "react";

import { laterPart } from "../../../lib/later";
import type { FindOpen } from "./find/find-keys";

const Bar = laterPart(() => import("./find/FindBar").then((m) => m.FindBar));
const Panel = laterPart(() => import("./ai/AiPanel").then((m) => m.AiPanel));

/** The find bar's field alone: the words typed in it are the bar's once it is here. */
function FindWaiting({ find, onFind }: { find: FindOpen; onFind(find: FindOpen): void }) {
  return (
    <input
      autoFocus
      className="kasten-find-waiting"
      aria-label="Find in page"
      placeholder="Find in page"
      value={find.seed}
      onChange={(e) => onFind({ ...find, seed: e.target.value, typed: true, left: false })}
      onFocus={() => find.left && onFind({ ...find, left: false })}
      // A window that loses the focus keeps its field; only another place in it counts.
      onBlur={(e) => document.activeElement !== e.target && onFind({ ...find, left: true })}
    />
  );
}

/** Takes the focus the panel will have. */
function AiWaiting() {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    place.current?.focus({ preventScroll: true });
  }, []);
  return <div ref={place} tabIndex={-1} aria-label="Opening Ask AI" onKeyDown={(e) => e.stopPropagation()} />;
}

type BarProps = Parameters<typeof import("./find/FindBar").FindBar>[0];

export function FindBar({ onFind, ...props }: BarProps & { onFind(find: FindOpen): void }) {
  return <Bar {...props} waiting={<FindWaiting find={props.find} onFind={onFind} />} />;
}

export function AiPanel(props: Parameters<typeof import("./ai/AiPanel").AiPanel>[0]) {
  return <Panel {...props} waiting={<AiWaiting />} />;
}
