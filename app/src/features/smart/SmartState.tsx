import "./smart.css";

import type { CSSProperties, ReactNode } from "react";

import { Button } from "../../ui/Button";
import { useDelayed } from "../../ui/useDelayed";
import { Wait } from "../../ui/Wait";
import { LOADING_LINE } from "./words";

/** One thing a person can do about it. */
export interface StateAction {
  label: string;
  run(): void;
  /** The one that helps most; the rest are quiet beside it. */
  main?: boolean;
  disabled?: boolean;
}

interface Props {
  /** What is so, in one line. */
  line: ReactNode;
  /** One more sentence, where the line alone leaves a question. */
  note?: ReactNode;
  /** The words of the page's own last error, as text. */
  error?: string | null;
  actions?: readonly StateAction[];
  /** Why the last press did not work. */
  problem?: string | null;
  /** For screen readers: what this group of buttons is about. Without it the line is said as it comes. */
  label?: string;
  /** A block inside a page: as low as it can be. */
  compact?: boolean;
  /** Something is wrong, so it is said at once. */
  alert?: boolean;
  className?: string;
}

/**
 * What stands where a smart page would be while it is not running: it waits
 * for a person, it is off, it was stopped, or it failed. Always one line that
 * says so and the button that helps.
 */
export function SmartState({ line, note, error, actions = [], problem, label, compact = false, alert = false, className = "" }: Props) {
  return (
    <div className={`kasten-smart-state ${className}`} data-compact={compact || undefined} role={label ? "group" : alert ? "alert" : "status"} aria-label={label}>
      <p className="kasten-smart-state-line">{line}</p>
      {note && <p className="kasten-smart-allow-note">{note}</p>}
      {error && <p className="kasten-smart-state-error">{error}</p>}
      {actions.length > 0 && (
        <div className="kasten-smart-state-actions">
          {actions.map((action) => (
            <Button key={action.label} size="sm" tone={action.main ? "primary" : "secondary"} disabled={action.disabled} onClick={action.run}>
              {action.label}
            </Button>
          ))}
        </div>
      )}
      {problem && (
        <p role="alert" className="kasten-smart-allow-problem">
          {problem}
        </p>
      )}
    </div>
  );
}

/** A page that is on its way: the room it had, and after a moment a word in it. */
export function SmartLoading({ height, over = false }: { height?: number; over?: boolean }) {
  const style: CSSProperties | undefined = height ? { minHeight: height } : undefined;
  return (
    <div className="kasten-smart-loading" data-over={over || undefined} style={style}>
      {over ? <Late /> : <Wait label={LOADING_LINE} />}
    </div>
  );
}

/** Over a frame that is there already, which screen readers have by its name: only the picture of the wait. */
function Late() {
  const late = useDelayed(true);
  return late ? (
    <span className="ui-wait-note" aria-hidden="true">
      <span className="ui-spinner" />
      {LOADING_LINE}…
    </span>
  ) : null;
}
