// The time of a talk, at the top of the presenter's view: how long it has gone on, large; how long it is meant to take, how it stands
// against that and what is left, small; and the time of day. It is drawn again every second, so it is a part of its own: the slides beside
// it are drawn again only when the talk moves.

import { type JSX, Suspense, lazy, useEffect, useState } from "react";

import { type Stopwatch, elapsedAt } from "./stopwatch.ts";
import { type TalkPlan, leftText, paceAt, paceText } from "./talk-pace.ts";
import type { Rehearsing } from "./useRehearsal.ts";

const TimeMenu = lazy(async () => ({ default: (await import("./TimeMenu.tsx")).TimeMenu }));

const two = (n: number): string => String(n).padStart(2, "0");

/** `12:03` or `1:12:03`. */
export function elapsedText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(total % 60)}` : `${two(m)}:${two(total % 60)}`;
}

/** The time now, refreshed each second. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  return now;
}

/** The time of day. */
export function TimeOfDay(): JSX.Element {
  const clock = new Date(useNow());
  return (
    <span className="ks-pv-fact" data-fact="clock" aria-label="Time now">
      {two(clock.getHours())}:{two(clock.getMinutes())}
    </span>
  );
}

export interface TalkClockProps {
  watch: Stopwatch;
  /** The run-through that is being timed: its time is the one shown, so there is only ever one clock. */
  rehearsing: Rehearsing | null;
  /** What was set as the talk's length, in minutes. */
  minutes: number | null;
  plan: TalkPlan | null;
  /** Where the talk is. */
  slide: string | null;
  step: number;
  steps: number;
  onToggle(): void;
  onReset(): void;
  onMinutes(minutes: number | null): void;
}

export function TalkClock({ watch, rehearsing, minutes, plan, slide, step, steps, onToggle, onReset, onMinutes }: TalkClockProps): JSX.Element {
  const now = useNow();
  const timed = rehearsing?.phase === "running" || rehearsing?.phase === "paused" ? rehearsing : null;
  const paused = timed ? timed.phase === "paused" : watch.stoppedAt !== null;
  const elapsed = timed ? timed.timingNow().totalMs : elapsedAt(watch, now);
  const pace = plan && slide !== null ? paceAt(plan, slide, step, steps, elapsed) : null;
  const aim = plan ? Math.max(1, Math.round(plan.totalMs / 60_000)) : null;
  const time = (
    <span className="ks-pv-timer" data-fact="timer" role="timer" aria-label={timed ? "Rehearsal time" : "Time spent"} data-paused={paused || undefined}>
      {elapsedText(elapsed)}
    </span>
  );
  return (
    <div className="ks-pv-time">
      <Suspense fallback={time}>
        <TimeMenu
          button={
            <>
              {time}
              <span className="ks-pv-aim">{paused ? "paused" : aim === null ? "" : `of ${aim} ${aim === 1 ? "minute" : "minutes"}`}</span>
            </>
          }
          paused={paused}
          minutes={minutes}
          onToggle={onToggle}
          onReset={onReset}
          onMinutes={onMinutes}
        />
      </Suspense>
      {plan ? (
        <>
          {pace ? (
            <span className="ks-pv-pacebar" aria-hidden="true" data-pace={pace.offMs > 0 ? "behind" : pace.offMs < 0 ? "ahead" : "on"}>
              <span className="ks-pv-pacebar-done" style={{ transform: `scaleX(${pace.done.toFixed(4)})` }} />
              <span className="ks-pv-pacebar-now" style={{ left: `${Math.min((elapsed / plan.totalMs) * 100, 100).toFixed(2)}%` }} />
            </span>
          ) : null}
          <span className="ks-pv-fact" data-fact="left" data-over={elapsed > plan.totalMs || undefined}>
            {leftText(plan.totalMs, elapsed)}
          </span>
          {pace ? (
            <span className="ks-pv-fact" data-fact="pace" data-pace={pace.offMs > 0 ? "behind" : pace.offMs < 0 ? "ahead" : "on"}>
              {paceText(pace)}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
