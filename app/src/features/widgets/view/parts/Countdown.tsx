import "./live.css";

import { memo, useRef } from "react";

import { Button } from "../../../../ui/Button";
import { useInView, useTick } from "../../data/tick";
import { clearTimer, pauseTimer, startTimer, timerKey, useTimer } from "../../data/timers";
import { one, secondsOf } from "../../model/table";
import { useWidget, type PartProps } from "../host";
import { clockOf, momentIn, spoken, until } from "./countdown-time";
import { Title } from "./Title";

/** The time to a day, or a timer to start. */
export const CountdownPart = memo(function CountdownPart({ part }: PartProps) {
  const to = one(part, "to");
  const timer = one(part, "timer");
  const seconds = timer ? secondsOf(timer) : null;
  const done = one(part, "done")?.trim() || null;
  return (
    <div className="kasten-w-countdown">
      <Title text={part.title} />
      {seconds !== null ? (
        <TimerFace title={part.title} seconds={seconds} done={done} />
      ) : timer ? (
        <Missing why={`“${timer}” is no length of time; write it as 25m or 1h 30m`} />
      ) : to ? (
        <DayFace to={to} done={done} />
      ) : (
        <Missing why="No day is set yet" />
      )}
    </div>
  );
});

function Missing({ why }: { why: string }) {
  return (
    <>
      <div className="kasten-w-big">–</div>
      <div className="kasten-w-fact">{why}</div>
    </>
  );
}

function DayFace({ to, done }: { to: string; done: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const now = useTick("minute", useInView(box));
  const moment = momentIn(to);
  if (!moment) return <Missing why={`“${to}” is no day; write it as 2026-12-31`} />;
  const { big, past } = until(moment, now);
  return (
    <div ref={box}>
      <div className="kasten-w-big">{past && done ? done : big}</div>
      <div className="kasten-w-fact">{moment.words}</div>
    </div>
  );
}

function TimerFace({ title, seconds, done }: { title: string; seconds: number; done: string | null }) {
  const { host } = useWidget();
  const box = useRef<HTMLDivElement>(null);
  const key = timerKey(host.pagePath, title, seconds);
  const timer = useTimer(key);
  const running = timer !== undefined && "end" in timer;
  const over = timer !== undefined && "over" in timer;
  const inView = useInView(box);
  const now = useTick("second", running && inView);
  const length = seconds * 1000;
  const left = Math.min(length, Math.max(0, timer === undefined ? length : "end" in timer ? timer.end - now : "left" in timer ? timer.left : 0));
  const words = done ?? (title ? `“${title}” is over` : "The time is up");
  const start = (ms: number) => startTimer(key, ms, words);
  return (
    <div ref={box}>
      <div className="kasten-w-timer">
        <div className="kasten-w-big" role="timer" aria-live="off" aria-label={over ? undefined : `${spoken(Math.floor(left / 1000))} left`}>
          {over ? (done ?? "Time is up") : clockOf(Math.floor(left / 1000))}
        </div>
        <div className="kasten-w-timer-acts">
          {timer === undefined ? (
            <Button size="sm" onClick={() => start(length)}>
              Start
            </Button>
          ) : (
            <>
              {running && (
                <Button size="sm" onClick={() => pauseTimer(key)}>
                  Pause
                </Button>
              )}
              {"left" in timer && (
                <Button size="sm" onClick={() => start(timer.left)}>
                  Go on
                </Button>
              )}
              <Button size="sm" tone={over ? "secondary" : "quiet"} onClick={() => (over || running ? start(length) : clearTimer(key))}>
                {over || running ? "Start again" : "Reset"}
              </Button>
            </>
          )}
        </div>
      </div>
      <div className="kasten-w-bar" aria-hidden="true">
        <span style={{ transform: `scaleX(${left / length})` }} />
      </div>
    </div>
  );
}
