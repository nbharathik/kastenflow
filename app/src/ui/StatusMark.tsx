// How far a thing is, as one small mark, the same in every view: an empty
// ring (to do), half full (in progress), full with a tick (done), crossed
// (dropped) and dotted (not planned). All its parts are always drawn, so a
// change fades and draws from one to the other.

import "./status-mark.css";

import { useRowList } from "./RowList";

export type Status = "todo" | "doing" | "done" | "dropped" | "someday";
export const STATUSES: readonly Status[] = ["someday", "todo", "doing", "done", "dropped"];

export const STATUS_NAMES: Record<Status, string> = { todo: "To do", doing: "In progress", done: "Done", dropped: "Dropped", someday: "Not planned" };

interface StatusMarkProps {
  status: Status;
  size?: 14 | 16;
  /** Its name for screen readers, where the view calls it something else; "" where the words stand beside it. */
  label?: string;
  className?: string;
}

export function StatusMark({ status, size = 14, label = STATUS_NAMES[status], className = "" }: StatusMarkProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      data-status={status}
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={`ui-status ${className}`}
    >
      <circle className="ui-status-ring" cx="8" cy="8" r="6.6" />
      <circle className="ui-status-dots" cx="8" cy="8" r="6.6" pathLength="24" />
      <path className="ui-status-half" d="M8 3.8a4.2 4.2 0 0 1 0 8.4z" />
      <circle className="ui-status-full" cx="8" cy="8" r="7.5" />
      <path className="ui-status-tick" d="m4.9 8.3 2.1 2.1 4.2-4.6" pathLength="1" />
      <path className="ui-status-cross" d="M5.7 5.7l4.6 4.6M10.3 5.7l-4.6 4.6" />
    </svg>
  );
}

/** The mark as a button: a press goes to the next state (or opens the choice of them). Its name says the state and what the press does. */
export function StatusButton({ status, size, label, does, onPress, tabIndex }: StatusMarkProps & { does: string; onPress: () => void; tabIndex?: number }) {
  // In a list with keys the letter S does this, so Tab does not stop at every row's mark. (A grid of its own says so by `tabIndex`.)
  const inList = useRowList() !== null;
  return (
    <button type="button" tabIndex={inList ? -1 : tabIndex} aria-label={`${label ?? STATUS_NAMES[status]}. ${does}`} title={does} className="ui-status-button" onClick={onPress}>
      <StatusMark status={status} size={size} label="" />
    </button>
  );
}
