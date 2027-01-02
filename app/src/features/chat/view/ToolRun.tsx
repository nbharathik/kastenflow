// A run of tool steps in an answer, as one quiet line: what they came to
// ("Read 3 pages, changed 1"), or the step it is on. It opens to a row for
// each, and the steps of one kind that did not work share one. What needs the
// person's eye stays in sight: a step that did not finish or waits for review,
// the newest picture a step made, and what did not work where the answer ends with it.

import { useState } from "react";

import { Icon } from "../../../ui/Icon";
import { useBoards } from "../../boards/store";
import { useWorkspace } from "../../workspace/store";
import { nameOf } from "../transcript";
import { clock, useElapsed } from "./use-elapsed";
import { FailedSteps } from "./FailedSteps";
import { meant, runWords, stepWords, wentWrong, type ToolPart } from "./step-words";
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
  if (!now) {
    const { done, looks } = runWords(parts);
    return (
      <>
        {done && <span className="kasten-chat-run-words">{done}</span>}
        {done && looks && " "}
        {looks && <span className="kasten-chat-run-looks">{done ? `· ${looks}` : looks}</span>}
      </>
    );
  }
  return (
    <span className="kasten-chat-run-words">
      {stepWords(now, (path) => nameOf(path, { notes, boards }))}…
    </span>
  );
}

/** The steps a line each, those of one tool that did not work together where the first of them stood. */
function lines(parts: ToolPart[]): ToolPart[][] {
  const out: ToolPart[][] = [];
  const missed = new Map<string, ToolPart[]>();
  for (const part of parts) {
    const tool = meant(part).name;
    const same = wentWrong(part) ? missed.get(tool) : undefined;
    if (same) {
      same.push(part);
      continue;
    }
    const line = [part];
    if (wentWrong(part)) missed.set(tool, line);
    out.push(line);
  }
  return out;
}

/** `since` is when the answer began, given to the run that says the time. `ended`: the answer is over and nothing came after these steps. */
export function ToolRun({ parts, live, since, ended = false }: { parts: ToolPart[]; live: boolean; since?: number; ended?: boolean }) {
  const [open, setOpen] = useState(false);
  // By its place in the run, which only grows: some servers give the same id to more than one call.
  const rows = (list: ToolPart[]) =>
    lines(list).map((line) => {
      const at = parts.indexOf(line[0]!);
      return wentWrong(line[0]!) ? <FailedSteps key={at} parts={line} /> : <ToolRow key={at} part={line[0]!} live={live} />;
    });
  const pictured = parts.findLast((part) => part.pictures?.length);
  const kept = parts.filter((part) => needsEye(part, live) || part === pictured || (ended && wentWrong(part)));
  // What is in sight anyway, and steps that all went wrong, need no line over them.
  if ((parts.length === 1 && kept.length === 1) || (!live && parts.every(wentWrong))) return <>{rows(parts)}</>;
  return (
    <div className="kasten-chat-run" data-open={open}>
      <button type="button" className="kasten-chat-run-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="chevron" className="kasten-chat-run-chevron size-3.5" />
        <RunWords parts={parts} live={live} />
        {stepNow(parts, live) && <Elapsed since={since} />}
      </button>
      {open ? <div className="kasten-chat-run-rows">{rows(parts)}</div> : rows(kept)}
    </div>
  );
}
