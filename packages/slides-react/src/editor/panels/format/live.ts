// When the words of a field go into the deck. In the panel it is once, when the field is left, so that one edit is one step of undo. In the
// window something new is made in it is at each key, so that the preview follows what is typed.

import { createContext, useContext, useEffect, useRef, useState } from "react";

export const LiveFields = createContext(false);

interface Words {
  text: string;
  /** The person typed: the field says this now. */
  type(text: string): void;
  /** Puts what was typed in the deck. */
  commit(): void;
  /** The field is left. */
  leave(): void;
  /** Puts back what the deck has. */
  back(): void;
}

/** The words in a field and when they are committed. */
export function useWords(value: string, mixed: boolean | undefined, onCommit: (text: string) => void): Words {
  const live = useContext(LiveFields);
  const [text, setText] = useState(value);
  // While it is typed in, a live field keeps what the person wrote: the deck may have it trimmed, and that would take the space just typed.
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value, mixed]);
  const commit = (): void => {
    if (text !== value) onCommit(text);
  };
  return {
    text,
    commit,
    back: () => setText(value),
    type(next) {
      setText(next);
      if (!live) return;
      typing.current = true;
      onCommit(next);
    },
    leave() {
      if (!live) return commit();
      typing.current = false;
      setText(value);
    },
  };
}
