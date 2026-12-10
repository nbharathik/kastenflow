import { type JSX, useId, useState } from "react";

import { TextButton } from "../ui/Button.tsx";
import type { DeckHistoryHost } from "./history-host.ts";

/** The longest name a version gets. */
const LONGEST = 120;

/**
 * "Name the deck as it is now": a name for the version, such as "Before the committee" or "Sent to Anna", that stays in the list and is
 * easy to find. It is a new entry in the history that changes nothing in the deck; naming again makes another. Not drawn when the host
 * cannot name versions.
 */
export function NameVersion({ history, beforeNaming, onNamed }: { history: DeckHistoryHost; beforeNaming(): Promise<void>; onNamed(label: string): void }): JSX.Element | null {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  const name = history.name;
  if (!name) return null;
  const submit = async (): Promise<void> => {
    const label = text.trim();
    if (label === "" || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      // What was just typed is saved first, so the name is for what is on the slides.
      await beforeNaming();
      await name.call(history, label);
      setText("");
      onNamed(label);
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : "The version could not be named.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="ks-hs-name"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={id}>Name the deck as it is now</label>
      <div className="ks-hs-name-row">
        <input id={id} className="ks-input" value={text} maxLength={LONGEST} placeholder="Before the committee" onChange={(event) => setText(event.target.value)} />
        <TextButton disabled={busy || text.trim() === ""} onClick={() => void submit()} title="Adds a named version to the list; the deck is not changed">
          Name it
        </TextButton>
      </div>
      {problem ? (
        <p className="ks-hs-note" role="alert">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
