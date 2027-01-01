// The small ? beside a setting's name: the longer explanation, kept out of the
// row until asked for. It opens with a click or Enter, and a second one,
// Escape or a click elsewhere closes it.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { usePresence } from "../../../../lib/presence";
import { Icon } from "../../../../ui/Icon";

export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();
  // The note fades out for a moment after it is closed.
  const { present, state } = usePresence(open, 140);
  const shown = useRef(children);
  if (open) shown.current = children;

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);

  return (
    <span
      ref={box}
      className="kasten-set-help"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        // The note closes, not the window it is in.
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }}
    >
      <button type="button" className="kasten-set-help-button" aria-label={`About ${label}`} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((was) => !was)}>
        <Icon name="help" className="size-[14px]" />
      </button>
      {present && (
        <span id={id} role="status" data-state={state} className="kasten-set-pop">
          {shown.current}
        </span>
      )}
    </span>
  );
}
