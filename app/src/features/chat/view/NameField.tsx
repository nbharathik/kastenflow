// A chat's name, being changed in its place: Enter or leaving the field keeps
// it, Escape leaves the old one.

import { useEffect, useRef, type FormEvent } from "react";

import { openLayer } from "../../../ui/layers";

export function NameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const field = useRef<HTMLInputElement>(null);
  // The field is gone once it has been answered: its blur then says nothing.
  const answered = useRef(false);
  const latest = useRef(onDone);
  latest.current = onDone;
  const answer = (next: string | null) => {
    if (answered.current) return;
    answered.current = true;
    // The same name again is no change: a chat that has none of its own keeps following its first question.
    latest.current(next === null || next.trim() === name ? null : next);
  };
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
    // Escape is this field's, not the panel's around it.
    const layer = openLayer();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !layer.isTop()) return;
      event.preventDefault();
      event.stopPropagation();
      answer(null);
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      layer.close();
    };
  }, []);
  return (
    <form
      className="kasten-chat-rename"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        answer(field.current?.value ?? "");
      }}
    >
      <input ref={field} name="name" aria-label="Chat name" defaultValue={name} maxLength={120} onBlur={(event) => answer(event.currentTarget.value)} />
    </form>
  );
}
