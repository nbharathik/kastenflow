import { useRef, useState } from "react";

import type { DeckInfo } from "../../lib/vault/types";

/** The deck's name, being typed in its place. Enter or leaving the field keeps it, Escape does not (null). */
export function DeckName({ info, onDone }: { info: DeckInfo; onDone(info: DeckInfo, title: string | null): void }) {
  const [text, setText] = useState(info.title);
  // Settled once: Enter, Escape and the field going away (which may blur it) must not each act on it.
  const settled = useRef(false);
  const done = (title: string | null) => {
    if (settled.current) return;
    settled.current = true;
    onDone(info, title);
  };
  return (
    <input
      autoFocus
      aria-label={`Name of ${info.title}`}
      value={text}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => done(text)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        done(event.key === "Enter" ? text : null);
      }}
      className="sh-name"
    />
  );
}
