// The quiet line over an agent's terminal: who works there, how much it
// changed and how much of that the person should look at.

import "./guard.css";

import { Button } from "../../../ui/Button";
import { undoAll } from "./acts";
import { setPanel, usePanel, useReport } from "./report";
import { barWords, copyWaits } from "./words";

export interface SessionProps {
  session: string;
  /** The agent as the person knows it: "Claude Code". */
  label: string;
  /** Its program still runs. */
  running: boolean;
}

export function SessionBar({ session, label, running }: SessionProps) {
  const { report } = useReport(session);
  const { open, busy } = usePanel(session);
  const words = barWords(report);
  if (words === null) return null;
  const copy = report !== null && copyWaits(report.session);
  const changed = report !== null && report.changes.length > 0;
  const shows = copy ? "copy" : "changes";
  return (
    <div className="kg-bar" role="group" aria-label={`${label}, session`}>
      <p className="kg-bar-words">
        <span className="kg-bar-name">{label}</span>
        {words.map((text, i) => (
          <span key={i} className={i > 0 ? "kg-bar-look" : undefined}>
            <span aria-hidden="true"> · </span>
            {text}
          </span>
        ))}
      </p>
      {(copy || changed) && (
        <Button size="sm" tone="quiet" aria-expanded={open === shows} onClick={() => setPanel(session, { open: open === shows ? null : shows, asked: true })}>
          {copy ? "Review changes" : "Show changes"}
        </Button>
      )}
      {!copy && report !== null && report.count > 0 && (
        <Button size="sm" tone="quiet" disabled={busy} onClick={() => void undoAll(session, label, running)}>
          Undo all
        </Button>
      )}
    </div>
  );
}
