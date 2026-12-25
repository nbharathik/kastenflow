// The history of an automation: each run in a line, and in full when opened:
// why it began, what it did, read and wrote, what it used and why it failed.

import { useId, useState, type ReactNode } from "react";

import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { titleOf } from "../workspace/names";
import { howFrom, useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { canUndo, runNow, stopRun, undoRun } from "./actions";
import type { Run, RunState } from "./types";
import { momentWords } from "./when";
import { ENGINE_NAMES, lengthWords, opening, STATE_WORDS, usedWords, WHY_WORDS } from "./words";

/** The colour of a state: only what went wrong and what waits have one. */
export const toneOf = (state: RunState): string => (state === "failed" ? "text-danger" : state === "waiting" ? "text-warning" : "");

export function Runs({ runs }: { runs: readonly Run[] }) {
  if (runs.length === 0) return <p className="kasten-auto-note">It has not run yet.</p>;
  return (
    <ul className="kasten-auto-runs" aria-label="Runs, the newest first">
      {runs.map((run) => (
        <RunRow key={run.id} run={run} />
      ))}
    </ul>
  );
}

function RunRow({ run }: { run: Run }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" className="kasten-auto-run" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        <Icon name={open ? "chevron-down" : "chevron"} className="size-3.5" />
        <span className="kasten-auto-run-when">{opening(momentWords(run.started))}</span>
        <span className={toneOf(run.state)}>{STATE_WORDS[run.state]}</span>
        {run.problem && !open && <span className="kasten-auto-run-problem">{run.problem}</span>}
        <span className="flex-1" />
        {run.ended !== null && <span className="kasten-auto-quiet">{lengthWords(run)}</span>}
      </button>
      {open && (
        <div id={id}>
          <InFull run={run} />
        </div>
      )}
    </li>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

function InFull({ run }: { run: Run }) {
  const used = usedWords(run);
  return (
    <div className="kasten-auto-run-full">
      <dl className="kasten-auto-facts">
        {run.problem && <Fact name="Why">{run.problem}</Fact>}
        <Fact name="Began">
          {WHY_WORDS[run.why]}
          {run.subjects.length > 0 && (
            <>
              : <Notes paths={run.subjects} />
            </>
          )}
        </Fact>
        {run.did.length > 0 && (
          <Fact name="Did">
            <ul>
              {run.did.map((words, i) => (
                <li key={i}>{words}</li>
              ))}
            </ul>
          </Fact>
        )}
        {run.said && <Fact name="Said">{run.said}</Fact>}
        {run.read.length > 0 && (
          <Fact name="Read">
            <Notes paths={run.read} />
          </Fact>
        )}
        {run.wrote.length > 0 && (
          <Fact name="Wrote">
            <Notes paths={run.wrote} />
          </Fact>
        )}
        {used && (
          <Fact name="Used">
            {run.engine && `${opening(ENGINE_NAMES[run.engine])}: `}
            {used}
          </Fact>
        )}
      </dl>
      {run.state === "running" ? (
        <Button size="sm" icon="stop" onClick={() => void stopRun(run)}>
          Stop
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" icon="refresh" onClick={() => void runNow(run)}>
            Run again
          </Button>
          {canUndo(run) && (
            <Button size="sm" icon="undo" onClick={() => void undoRun(run)}>
              Undo
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** This many are named; the rest with a press. */
const NAMED = 8;

/** Files by their titles, each a link; one that is gone is only named. */
function Notes({ paths }: { paths: readonly string[] }) {
  const notes = useWorkspace((s) => s.notes);
  const [all, setAll] = useState(false);
  return (
    <span className="kasten-auto-notes">
      {(all ? paths : paths.slice(0, NAMED)).map((path) => {
        const note = noteAt(notes, path);
        return note ? (
          <button key={path} type="button" className="kasten-auto-link" onClick={(event) => useWorkspace.getState().openPath(path, howFrom(event))}>
            {titleOf(note)}
          </button>
        ) : (
          <span key={path}>{path}</span>
        );
      })}
      {!all && paths.length > NAMED && (
        <button type="button" className="kasten-auto-link" onClick={() => setAll(true)}>
          and {paths.length - NAMED} more
        </button>
      )}
    </span>
  );
}
