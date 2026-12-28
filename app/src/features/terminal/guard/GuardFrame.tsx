// A terminal with its guardrails around it: the bar on top, and what the
// session changed beside it, or over it where the pane is narrow.

import "./guard.css";

import { lazy, Suspense, useEffect, useRef, type ReactNode, type RefObject } from "react";

import { useLeaveGhost } from "../../../lib/presence";
import { useTakesRoom } from "../../../lib/room-glide";
import { say } from "../../../lib/say";
import { useNarrow } from "../../../lib/use-narrow";
import { SideEdge } from "../../../ui/SideEdge";
import { setPanel, usePanel, useReport } from "./report";
import { SessionBar } from "./SessionBar";
import { copyWaits } from "./words";

const ChangesPanel = lazy(() => import("./ChangesPanel").then((m) => ({ default: m.ChangesPanel })));
const CopyReview = lazy(() => import("./CopyReview").then((m) => ({ default: m.CopyReview })));

/** From this width on the changes stand beside the terminal. */
const BESIDE = 900;

interface Props {
  /** The watched session; null where nothing is watched (a vault without history). */
  session: string | null;
  label: string;
  running: boolean;
  /** The terminal. */
  children: ReactNode;
}

export function GuardFrame({ session, label, running, children }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(frame, BESIDE);
  const { open, asked } = usePanel(session);
  const { report } = useReport(session);
  const waits = report !== null && copyWaits(report.session);

  // A session in a copy that ends leaves a question: what of it comes into the vault.
  const ran = useRef(false);
  useEffect(() => {
    if (running) ran.current = true;
    else if (ran.current && waits && session !== null) {
      ran.current = false;
      setPanel(session, { open: "copy", asked: false });
      say(`${label} ended. Its changes wait for you to bring them in.`);
    }
  }, [running, waits, session, label]);

  const Panel = open === "copy" ? CopyReview : ChangesPanel;
  return (
    <div ref={frame} className="kg-frame" data-over={narrow || undefined}>
      {session !== null && <SessionBar session={session} label={label} running={running} />}
      <div ref={body} className="kg-body">
        <div className="kg-main" inert={narrow && open !== null}>
          {children}
        </div>
        {session !== null && open !== null && (
          <Beside room={body}>
            <Suspense fallback={<div className="kg-panel" />}>
              <Panel session={session} label={label} running={running} takeFocus={asked} onClose={() => setPanel(session, { open: null })} />
            </Suspense>
          </Beside>
        )}
      </div>
    </div>
  );
}

/** The column the changes stand in. It slides in, also while their code is still on its way, and out. */
function Beside({ room, children }: { room: RefObject<HTMLElement | null>; children: ReactNode }) {
  const column = useRef<HTMLDivElement>(null);
  useTakesRoom(column, () => room.current);
  useLeaveGhost(column, 140, true);
  return (
    <div ref={column} className="kg-beside">
      {children}
      <SideEdge of="changes" label="Resize the changes" edge="left" min={300} max={900} rest={360} />
    </div>
  );
}
