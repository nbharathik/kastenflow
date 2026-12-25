import { type JSX, useEffect, useMemo, useRef, useState } from "react";

import { TextButton } from "../ui/Button.tsx";
import type { EditorSession } from "../session/session.ts";
import { type Trying, tryAnimations } from "./animations.ts";
import type { Later } from "./later.ts";
import { PlayOnce } from "./PlayOnce.tsx";
import type { PreflightReport } from "./types.ts";
import "./animations.css";

/** Said only when trying them takes a while: results that are known come at once. */
const SOON_MS = 300;

/**
 * What a look at a talk does about its animations: it tries each one out, out of sight and one at a time, for as long as this is open, and
 * offers to play the ones this computer has not met. What it finds goes into the list above.
 */
export function AnimationChecks({ session, report, later, onLater }: { session: EditorSession; report: PreflightReport; later: Later; onLater(change: (now: Later) => Later): void }): JSX.Element | null {
  const { animations } = session.host;
  const unknown = useMemo(() => [...new Set(report.warnings.flatMap((issue) => (issue.rule === "animation-unknown" && issue.file ? [issue.file] : [])))], [report]);
  const left = unknown.filter((path) => !later.played.includes(path));
  const [playing, setPlaying] = useState<string[] | null>(null);
  const [trying, setTrying] = useState<Trying | null>(null);
  const [slow, setSlow] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const tell = useRef(onLater);
  tell.current = onLater;

  // Again once some were played, for those. Not while one is being played: two at once would make both stutter.
  const idle = playing === null;
  const round = later.played.length;
  useEffect(() => {
    if (!animations || !idle) return;
    const run = new AbortController();
    stop.current = run;
    const timer = setTimeout(() => setSlow(true), SOON_MS);
    void tryAnimations(animations, session.deck, {
      signal: run.signal,
      onStep: setTrying,
      onFound: (issues) => tell.current((now) => ({ ...now, found: [...now.found, ...issues] })),
    }).finally(() => {
      clearTimeout(timer);
      if (stop.current !== run) return;
      setTrying(null);
      setSlow(false);
    });
    return () => {
      clearTimeout(timer);
      stop.current = null;
      run.abort();
      setTrying(null);
      setSlow(false);
    };
  }, [animations, session, idle, round]);

  if (!animations) return null;
  if (playing) {
    return (
      <PlayOnce
        session={session}
        paths={playing}
        onPlayed={(path) => tell.current((now) => (now.played.includes(path) ? now : { ...now, played: [...now.played, path] }))}
        onDone={() => setPlaying(null)}
      />
    );
  }
  return (
    <div className="ks-pf-animations">
      {left.length > 0 ? (
        <TextButton onClick={() => setPlaying(left)}>{left.length === 1 ? "Play it once" : "Play them once"}</TextButton>
      ) : null}
      {trying && slow ? (
        <p className="ks-pf-trying" role="status">
          Trying the animations: {Math.min(trying.done + 1, trying.total)} of {trying.total}
          <TextButton onClick={() => stop.current?.abort()}>Stop</TextButton>
        </p>
      ) : null}
    </div>
  );
}
