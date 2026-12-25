import { type FormEvent, type ReactNode, useId, useState } from "react";

import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";

const LONGEST = 120;

interface Props {
  title: string;
  /** What the name was, or one that fits: chosen as the dialog opens, so typing replaces it. */
  name: string;
  /** The button: "Keep". */
  act: string;
  children?: ReactNode;
  /** Does it; false when it failed (which was said), and the dialog stays. */
  onName(name: string): Promise<boolean>;
  onClose(): void;
}

/** One name, asked for with one that fits already there: Enter takes it. */
export function NameDialog({ title, name, act, children, onName, onClose }: Props) {
  const [text, setText] = useState(name);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || text.trim() === "") return;
    setBusy(true);
    if (await onName(text.trim())) onClose();
    else setBusy(false);
  };
  return (
    <Modal label={title} onClose={onClose} className="ui-dialog w-[min(100%,440px)]">
      <form onSubmit={(event) => void submit(event)} className="contents">
        <h2 className="ui-dialog-title">{title}</h2>
        <div className="ui-dialog-body">
          {children}
          <label htmlFor={id} className="sr-only">
            Name
          </label>
          <input id={id} autoFocus type="text" className="ui-field w-full" value={text} maxLength={LONGEST} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setText(event.target.value)} />
        </div>
        <footer className="ui-dialog-foot">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={busy || text.trim() === ""}>
            {act}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
