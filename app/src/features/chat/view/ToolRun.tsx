// A run of tool steps in an answer, as one quiet line: what they came to
// ("Read 3 pages, changed 1"), or the step it is on. It opens to a row for
// each. What needs the person's eye stays in sight: a step that failed, did not
// finish or waits for review, and the newest picture a step made.

import { useRef, useState } from "react";

import { useFlip } from "../../../lib/flip";
import { useFoldGlide } from "../../../lib/fold-glide";
import { Icon } from "../../../ui/Icon";
import { useBoards } from "../../boards/store";
import { useWorkspace } from "../../workspace/store";
import { nameOf } from "../transcript";
import { clock, useElapsed } from "./use-elapsed";
import { runWords, stepWords, type ToolPart } from "./step-words";
import { needsEye, ToolRow } from "./ToolRow";

/** The step a run is on, while the answer works. */
export const stepNow = (parts: ToolPart[], live: boolean): ToolPart | undefined => (live ? parts.findLast((p) => p.result === null) : undefined);

/** How long the answer has worked. */
function Elapsed({ since }: { since: number | undefined }) {
  return <span className="kasten-chat-run-time">{clock(useElapsed(since, true))}</span>;
}

/** The line of a run: the step under way while there is one, else what the steps came to. */
function RunWords({ parts, live }: { parts: ToolPart[]; live: boolean }) {
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const now = stepNow(parts, live);
  if (!now) return <span className="kasten-chat-run-words">{runWords(parts)}</span>;
  return (
    <span className="kasten-chat-run-words">
      {stepWords(now, (path) => nameOf(path, { notes, boards }))}…
    </span>
  );
}

/** `since` is when the answer began, given to the run that says the time. */
export function ToolRun({ parts, live, since }: { parts: ToolPart[]; live: boolean; since?: number }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // By its place in the run, which only grows: some servers give the same id to more than one call.
  const rows = (list: ToolPart[]) => list.map((part) => <ToolRow key={parts.indexOf(part)} part={part} live={live} />);
  const pictured = parts.findLast((part) => part.pictures?.length);
  const kept = parts.filter((part) => needsEye(part, live) || part === pictured);
  // Rows that stay in sight slide up as others fold away or finish.
  useFlip(box, `${open}|${kept.map((p) => p.call.id).join(",")}`);
  // And so does the answer under them.
  useFoldGlide(box, open, { stage: kept.length, flips: true });
  // One step that is in sight anyway needs no line over it.
  if (parts.length === 1 && kept.length === 1) return <>{rows(parts)}</>;
  return (
    <div ref={box} className="kasten-chat-run" data-open={open}>
      <button type="button" className="kasten-chat-run-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="chevron" className="kasten-chat-run-chevron size-3.5" />
        <RunWords parts={parts} live={live} />
        {stepNow(parts, live) && <Elapsed since={since} />}
      </button>
      {open ? <div className="kasten-chat-run-rows is-entering">{rows(parts)}</div> : rows(kept)}
    </div>
  );
}
