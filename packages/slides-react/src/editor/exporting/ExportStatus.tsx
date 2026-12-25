import { type JSX, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import type { Progress } from "../../export/job.ts";
import { editorOf, focusHome } from "../focus/home.ts";
import type { EditorUi } from "../ui-state.ts";
import { IconButton } from "../ui/Button.tsx";
import "./export-status.css";

/** An export that is over sooner than this is never seen; one that is seen stays this long at least, so that it does not flash; and it takes this long to go. */
const AFTER_MS = 200;
const LEAST_MS = 300;
const LEAVE_MS = 140;

type Phase = "none" | "shown" | "leaving";

/** What a sign of something running shows of itself while `running` and after it. */
function usePhase(running: boolean): Phase {
  const [phase, setPhase] = useState<Phase>("none");
  const since = useRef(0);
  useEffect(() => {
    if (phase === (running ? "shown" : "none")) return;
    const next: Phase = running ? "shown" : phase === "shown" ? "leaving" : "none";
    const wait = running ? (phase === "none" ? AFTER_MS : 0) : next === "leaving" ? Math.max(0, since.current + LEAST_MS - performance.now()) : LEAVE_MS;
    const timer = setTimeout(() => {
      since.current = performance.now();
      setPhase(next);
    }, wait);
    return () => clearTimeout(timer);
  }, [running, phase]);
  return phase;
}

/** The ring that fills: a circle of 100 units, so that the share done is its length. A part of it goes round when the share is not known. */
function Ring({ doing, done, total }: Progress): JSX.Element {
  const counted = total > 0;
  return (
    <span
      className={`ks-export-ring${counted ? "" : " is-turning"}`}
      role="progressbar"
      aria-label={doing}
      aria-valuemin={0}
      aria-valuemax={counted ? total : undefined}
      aria-valuenow={counted ? done : undefined}
      aria-valuetext={counted ? `${done} of ${total}` : undefined}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <circle className="ks-export-done" cx="12" cy="12" r="10" pathLength={100} strokeDasharray={`${counted ? Math.round((done / total) * 100) : 25} 100`} />
      </svg>
    </span>
  );
}

/**
 * The file that is being made, in the top bar: a ring that fills round the cross that stops it, and before it, where the bar has room
 * to spare, what is done now and how far it is. Nothing is drawn for a file that is ready before a person would wonder. It is said aloud
 * once, not with every slide; how it ended is said by the notice that comes then. It is also the bar's spare room itself, so that the
 * words can never push the menus aside.
 */
export function ExportStatus({ ui }: { ui: EditorUi }): JSX.Element {
  const running = useSyncExternalStore(ui.exporting.subscribe, ui.exporting.getSnapshot);
  const phase = usePhase(running !== null);
  const last = useRef(running);
  if (running) last.current = running;
  const now = phase === "none" ? null : (running ?? last.current);
  const box = useRef<HTMLSpanElement>(null);
  const spare = useRef<HTMLSpanElement>(null);
  const shown = now !== null;
  // The search makes room for the button by this mark on the bar.
  useLayoutEffect(() => {
    const bar = shown ? spare.current?.closest(".ks-titlebar") : null;
    bar?.setAttribute("data-exporting", "");
    return () => bar?.removeAttribute("data-exporting");
  }, [shown]);
  const cancel = phase === "shown" ? now?.cancel : null;
  const stoppable = Boolean(cancel);
  // The keys do not stay on a button that is going, or that cannot be pressed any more.
  useLayoutEffect(() => {
    if (!stoppable && box.current?.contains(document.activeElement)) focusHome(editorOf(box.current));
  }, [stoppable]);

  const leaving = phase === "leaving" ? " is-leaving" : "";
  return (
    <>
      <span ref={spare} className="ks-title-spacer">
        {now ? (
          <span className={`ks-export-words${leaving}`} aria-hidden="true">
            <span className="ks-export-doing">{now.doing}</span>
            {now.total > 0 ? <span className="ks-export-count">{`${now.done} of ${now.total}`}</span> : null}
          </span>
        ) : null}
      </span>
      <span className="ks-canvas-live" aria-live="polite">
        {phase === "shown" ? "Making the file. You can cancel it in the top bar." : ""}
      </span>
      {now ? (
        <span ref={box} className={`ks-export${leaving}`}>
          <IconButton icon="x" label="Cancel the export" disabled={!stoppable} onClick={() => cancel?.()} />
          <Ring {...now} />
        </span>
      ) : null}
    </>
  );
}
