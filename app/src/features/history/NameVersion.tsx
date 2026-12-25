// The name of a version, typed in place: Enter gives it, Esc lets it be.

import { useState } from "react";

import { Button } from "../../ui/Button";

/** The longest name, in characters, as the vault takes it. */
const MOST = 120;

export function NameVersion({ label, onName, onClose }: { label: string; onName(label: string): void; onClose(): void }) {
  const [text, setText] = useState(label);
  const name = text.trim();
  return (
    <form
      className="history-name-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (name && name !== label) onName(name);
        else onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose();
      }}
    >
      <input autoFocus value={text} maxLength={MOST} aria-label="Name of this version" placeholder="Before the committee" className="ui-field history-name" onFocus={(event) => event.target.select()} onChange={(event) => setText(event.target.value)} />
      <Button size="sm" type="submit" disabled={!name}>
        Save
      </Button>
    </form>
  );
}
