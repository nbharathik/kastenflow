// "2 of 7", with the way to the next and the previous change: two buttons,
// and Alt+↓ and Alt+↑ from anywhere in the pane, the text included.

import "./change-steps.css";

import { useEffect, useRef } from "react";

import { inFocusedPane, modalOpen } from "../../lib/keys";
import { IconButton } from "../../ui/Button";
import { capOf } from "../../ui/Kbd";
import { isMac } from "../shortcuts/keymap";

export interface ChangeStepsProps {
  count: number;
  /** Which one is shown, from 0; -1 before the first. */
  current: number;
  onNext: () => void;
  onPrevious: () => void;
}

/** Fields that have their own use for the keys: a list opens with Alt+↓. */
const FIELD = "input, textarea, select, [role='combobox']";

export function ChangeSteps({ count, current, onNext, onPrevious }: ChangeStepsProps) {
  const root = useRef<HTMLSpanElement>(null);
  const steps = useRef({ onNext, onPrevious });
  useEffect(() => {
    steps.current = { onNext, onPrevious };
  }, [onNext, onPrevious]);
  const any = count > 0;
  useEffect(() => {
    if (!any) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented || event.isComposing) return;
      if (modalOpen() ? !root.current?.closest('[aria-modal="true"]') : !inFocusedPane(root.current)) return;
      if ((event.target as Element | null)?.closest?.(FIELD)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "ArrowDown") steps.current.onNext();
      else steps.current.onPrevious();
    };
    // Heard on the way in: the text would move its caret first.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [any]);
  const keys = (arrow: string) => capOf(`Alt+${arrow}`, isMac());
  return (
    <span ref={root} className="change-steps" role="group" aria-label="Changes">
      <span className="change-steps-count">{!any ? "No changes" : current < 0 ? `${count} ${count === 1 ? "change" : "changes"}` : `${current + 1} of ${count}`}</span>
      <IconButton icon="chevron-up" size="sm" label="Previous change" title={`Previous change (${keys("↑")})`} aria-keyshortcuts="Alt+ArrowUp" disabled={!any} onClick={onPrevious} />
      <IconButton icon="chevron-down" size="sm" label="Next change" title={`Next change (${keys("↓")})`} aria-keyshortcuts="Alt+ArrowDown" disabled={!any} onClick={onNext} />
    </span>
  );
}

export default ChangeSteps;
