// "Add the next step": one line to type in. The focus stays for the one after
// it, and what could not be added comes back.

import { useRef, useState } from "react";

import { addStep } from "./step-actions";

interface Props {
  folder: string;
  title: string;
  placeholder: string;
  autoFocus?: boolean;
  /** Enter with nothing typed. */
  onNothing?(): void;
  /** After one was added. */
  onAdded?(): void;
}

export function AddStep({ folder, title, placeholder, autoFocus, onNothing, onAdded }: Props) {
  const [text, setText] = useState("");
  const busy = useRef(false);
  const add = async () => {
    const words = text;
    if (busy.current) return;
    if (!words.trim()) return onNothing?.();
    busy.current = true;
    setText("");
    const added = await addStep(folder, words);
    busy.current = false;
    if (added) onAdded?.();
    else setText((now) => now || words);
  };
  return (
    <input
      className="ui-field kasten-add-step"
      value={text}
      autoFocus={autoFocus}
      aria-label={`Add a next step to “${title}”`}
      placeholder={placeholder}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          void add();
        } else if (event.key === "Escape" && text) {
          event.preventDefault();
          event.stopPropagation();
          setText("");
        }
      }}
    />
  );
}
