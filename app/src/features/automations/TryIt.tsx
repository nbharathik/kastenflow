// What a run would do now, worked out without doing it: each step in words,
// the files as the steps would leave them, and what an agent would be sent.

import { useEffect, useState } from "react";

import { Button } from "../../ui/Button";
import { Disclosure } from "../../ui/Disclosure";
import { Modal } from "../../ui/Modal";
import { ErrorState } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import { ChangeSet } from "../chat/changes/ChangeSet";
import { message } from "../review/store";
import { useWorkspace } from "../workspace/store";
import { tidied } from "./draft";
import type { Draft, Trial } from "./types";

export function TryIt({ draft, onClose }: { draft: Draft; onClose(): void }) {
  const [trial, setTrial] = useState<Trial | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let here = true;
    setProblem(null);
    useWorkspace
      .getState()
      .client?.automationTry(tidied(draft))
      .then(
        (done) => here && setTrial(done),
        (err: unknown) => here && setProblem(message(err)),
      );
    return () => {
      here = false;
    };
  }, [draft, turn]);

  const changes = trial ? trial.changes.files.length + trial.changes.pictures.length : 0;
  return (
    <Modal label={`What “${draft.title || "it"}” would do`} onClose={onClose} className="kasten-auto-sheet">
      <header className="kasten-auto-sheet-head">
        <h2>What it would do now</h2>
      </header>
      <div className="kasten-auto-sheet-body">
        {problem ? (
          <ErrorState title="This could not be tried" message={problem} onRetry={() => setTurn((n) => n + 1)} />
        ) : !trial ? (
          <Wait label="Working out what it would do" />
        ) : (
          <>
            {trial.steps.length > 0 && (
              <ol className="kasten-auto-did" aria-label="Its steps">
                {trial.steps.map((words, i) => (
                  <li key={i}>{words}</li>
                ))}
              </ol>
            )}
            {trial.notes.map((note) => (
              <p key={note} className="kasten-auto-note">
                {note}
              </p>
            ))}
            {trial.prompt !== null && (
              <Disclosure title="What the agent would be sent" className="kasten-auto-more">
                <pre className="kasten-auto-prompt">{trial.prompt}</pre>
              </Disclosure>
            )}
            {changes > 0 ? <ChangeSet view={{ ...trial.changes, steps: [] }} by="the automation" /> : trial.prompt === null && <p className="kasten-auto-note">With your notes as they are, it would change nothing.</p>}
          </>
        )}
      </div>
      <footer className="kasten-auto-sheet-foot">
        <p role="status">{trial && (trial.prompt === null ? "Nothing was changed." : "Nothing was changed, and no agent was asked.")}</p>
        <Button autoFocus onClick={onClose}>
          Close
        </Button>
      </footer>
    </Modal>
  );
}
