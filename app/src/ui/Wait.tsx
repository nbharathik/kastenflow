// What a wait looks like, by how long it is (the rule the app follows):
//   - under a fifth of a second: nothing, so a quick read never flashes;
//   - a whole view: a skeleton of its shape (`view`);
//   - up to ten seconds, for a part of a view: a spinner with its words;
//   - over five seconds, where it can be left: a line that says so, with Cancel
//     (`onCancel`);
//   - longer, and known: a progress bar with a time estimate (a <progress>,
//     as the downloads have), not this.
// Screen readers hear the words at once; only the picture waits. A
// placeholder that has come stays for a moment, so it never flashes either:
// `Loading` sees to that, as it knows when the wait ends.

import "./kit.css";
import "./wait.css";

import { useEffect, useState, type ReactNode } from "react";

import { Button } from "./Button";
import { DELAY_MS, useDelayed } from "./useDelayed";

/** How long a wait shows nothing. */
export const WAIT_MS = DELAY_MS;
/** How long until a wait that can be left offers Cancel. */
export const LONG_MS = 5000;

/** Whether `ms` have passed since this mounted. */
export function useAfter(ms: number): boolean {
  const [late, setLate] = useState(ms <= 0);
  useEffect(() => {
    if (ms <= 0) return;
    const timer = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return late;
}

export type SkeletonShape = "page" | "deck" | "board" | "cards" | "list" | "thread";

const BLOCKS: Record<SkeletonShape, number> = { page: 6, deck: 2, board: 6, cards: 8, list: 8, thread: 4 };

/** Still blocks in the shape of what is loading; they never animate, so reduced motion needs nothing. */
export function Skeleton({ shape, label = "Loading" }: { shape: SkeletonShape; label?: string }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}…</span>
      <div className={`ui-shape is-${shape}`} aria-hidden="true" data-shape={shape}>
        {Array.from({ length: BLOCKS[shape] }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    </div>
  );
}

interface WaitProps {
  /** What is being waited for, in words: "Opening the board". */
  label: string;
  /** The whole view is waiting: a skeleton, not a spinner. */
  view?: boolean;
  /** Nothing shows for this long; tests set 0. */
  delay?: number;
  className?: string;
  /** Leaves off waiting. Where it is given, a long wait offers Cancel. */
  onCancel?: () => void;
}

/** What a long wait adds: that it takes long, and the way out. */
function LongWait({ onCancel }: { onCancel(): void }) {
  if (!useAfter(LONG_MS)) return null;
  return (
    <span className="ui-wait-long">
      This is taking longer than usual.
      <Button size="sm" onClick={onCancel}>
        Cancel
      </Button>
    </span>
  );
}

export function Wait({ label, view = false, delay = WAIT_MS, className = "", onCancel }: WaitProps) {
  const late = useDelayed(true, delay);
  return (
    <div role="status" aria-busy="true" className={`ui-wait${view ? " is-view" : ""} ${className}`}>
      <span className="sr-only">{label}…</span>
      {late &&
        (view ? (
          <div className="ui-bones" aria-hidden="true">
            <span className="ui-bone is-title" />
            <span className="ui-bone" />
            <span className="ui-bone is-short" />
            <span className="ui-bone" />
          </div>
        ) : (
          <span className="ui-wait-note" aria-hidden="true">
            <span className="ui-spinner" />
            {label}…
          </span>
        ))}
      {onCancel && <LongWait onCancel={onCancel} />}
    </div>
  );
}

interface LoadingProps {
  /** Whether it is still being waited for. */
  when: boolean;
  /** What is being waited for, in words. */
  label: string;
  /** The placeholder has the shape of what follows. */
  shape: SkeletonShape;
  /** What was waited for. Give a function where it cannot be drawn before it is there. */
  children: ReactNode | (() => ReactNode);
}

/** A part that loads: nothing at first, then its shape, then the thing itself, without a flash on the way. */
export function Loading({ when, label, shape, children }: LoadingProps) {
  const late = useDelayed(when);
  if (late) return <Skeleton shape={shape} label={label} />;
  if (when) {
    return (
      <span role="status" aria-busy="true" className="sr-only">
        {label}…
      </span>
    );
  }
  return <>{typeof children === "function" ? children() : children}</>;
}
