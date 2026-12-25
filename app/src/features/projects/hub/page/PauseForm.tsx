// Pausing a project: what it waits for and the day it comes back, both of
// which may be left empty. Enter pauses.

import "./standing.css";

import { useId, useRef, useState } from "react";

import { dayOf } from "../../../../lib/dates";
import { Button } from "../../../../ui/Button";
import { DateField } from "../../../../ui/DateField";
import { Modal } from "../../../../ui/Modal";
import { titleOf } from "../../../workspace/names";
import { MOST_REASON, pauseProject, usePauseAsk, type PausePage } from "./pause";

interface Props {
  page: PausePage;
  /** It stands among other questions, which have the main button. */
  among?: boolean;
  onDone(): void;
  onCancel(): void;
}

export function PauseForm({ page, among, onDone, onCancel }: Props) {
  const { paused_until, paused_for, status } = page.props;
  const [until, setUntil] = useState(() => (status === "Paused" ? (dayOf(paused_until) ?? "") : ""));
  const [why, setWhy] = useState(() => (status === "Paused" && typeof paused_for === "string" ? paused_for : ""));
  const busy = useRef(false);
  const id = useId();
  const keep = async () => {
    if (busy.current) return;
    busy.current = true;
    const kept = await pauseProject(page, until || null, why);
    busy.current = false;
    if (kept) onDone();
  };
  return (
    <form
      className="kasten-pause-form"
      onSubmit={(event) => {
        event.preventDefault();
        void keep();
      }}
    >
      <label htmlFor={id}>What it waits for</label>
      <input id={id} className="ui-field" value={why} maxLength={MOST_REASON} autoFocus placeholder="Under review" onChange={(event) => setWhy(event.target.value)} />
      <label htmlFor={`${id}-day`}>Until</label>
      <DateField id={`${id}-day`} label="Until" value={until} placeholder="No day" onChange={(day) => setUntil(day ?? "")} />
      <p>It is active again from that day on. Until then nothing asks about it.</p>
      <div className="ui-dialog-foot">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" tone={among ? undefined : "primary"}>
          Pause
        </Button>
      </div>
    </form>
  );
}

/** The form in a dialog, for whatever called `askToPause`. */
export function PauseAsk() {
  const page = usePauseAsk((s) => s.page);
  const title = useId();
  if (!page) return null;
  const close = () => usePauseAsk.setState({ page: null });
  return (
    <Modal labelledBy={title} onClose={close} className="ui-dialog">
      <h2 id={title} className="ui-dialog-title">
        Pause “{titleOf(page)}”
      </h2>
      <PauseForm key={page.path} page={page} onDone={close} onCancel={close} />
    </Modal>
  );
}
