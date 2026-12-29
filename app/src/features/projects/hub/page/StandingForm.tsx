// The one sentence that says how a project stands: what it was last, the
// state, and the words. Enter keeps it. Used beside the list, in going
// through the projects and in the project's own overview.

import "./standing.css";

import { useId, useRef, useState } from "react";

import { nearDay } from "../../../../lib/dates";
import { useToday } from "../../../../lib/use-today";
import type { ProjectStanding } from "../../../../lib/vault/project-types";
import { Button } from "../../../../ui/Button";
import { Segmented } from "../../../../ui/Segmented";
import { saveStanding, STANDING_STATES, type StandingState } from "./standing";

/** The newest sentence as it is read: a mark, the state, the words and the day. */
export function StandingWords({ standing }: { standing: ProjectStanding }) {
  const today = useToday();
  return (
    <p className="kasten-standing-words">
      {standing.state && (
        <span className="kasten-standing-state" data-state={standing.state}>
          {standing.state}
        </span>
      )}
      <span>{standing.text}</span>
      {standing.day && <time dateTime={standing.day}>{nearDay(standing.day, today)}</time>}
    </p>
  );
}

const CHOICES = STANDING_STATES.map((value) => ({ value, label: value }));

interface FormProps {
  project: { path: string; title: string };
  standing: ProjectStanding | null;
  autoFocus?: boolean;
  /** After it was kept, or left with nothing written (`false`). */
  onDone?(kept: boolean): void;
  /** Escape in the field; without it the key goes on to what is around the form. */
  onCancel?(): void;
}

export function StandingForm({ project, standing, autoFocus, onDone, onCancel }: FormProps) {
  const [state, setState] = useState<StandingState>(standing?.state ?? "On track");
  const [text, setText] = useState("");
  const busy = useRef(false);
  const id = useId();
  const keep = async () => {
    if (busy.current) return;
    if (!text.trim()) return onDone?.(false);
    busy.current = true;
    const kept = await saveStanding(project, state, text);
    busy.current = false;
    if (!kept) return;
    setText("");
    onDone?.(true);
  };
  return (
    <form
      className="kasten-standing-form"
      onSubmit={(event) => {
        event.preventDefault();
        void keep();
      }}
    >
      <Segmented label="How it stands" value={state} choices={CHOICES} onChange={setState} radio />
      <span className="kasten-standing-line">
        <label htmlFor={id} className="sr-only">
          {`How “${project.title}” stands, in one sentence`}
        </label>
        <input
          id={id}
          className="ui-field"
          value={text}
          autoFocus={autoFocus}
          placeholder="One sentence, then Enter"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !onCancel || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }}
        />
        <Button type="submit" disabled={!text.trim() && !onDone}>
          {text.trim() || !onDone ? "Add" : "No change"}
        </Button>
      </span>
    </form>
  );
}

/** The newest sentence with the way to write the next one. */
export function Standing({ project, standing }: { project: { path: string; title: string }; standing: ProjectStanding | null }) {
  const [writing, setWriting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setWriting(false);
    requestAnimationFrame(() => button.current?.focus());
  };
  return (
    <div className="kasten-standing">
      {standing && <StandingWords standing={standing} />}
      {writing ? (
        <StandingForm project={project} standing={standing} autoFocus onDone={close} onCancel={close} />
      ) : (
        <button ref={button} type="button" className="kasten-standing-add" onClick={() => setWriting(true)}>
          {standing ? "Say how it stands now" : "Say how it stands"}
        </button>
      )}
    </div>
  );
}
