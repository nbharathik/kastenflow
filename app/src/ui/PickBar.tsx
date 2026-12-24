// The bar at the foot of a list while something is picked: how many, what can
// be done with them (each with its key), everything else, and letting go. It
// comes up as the first one is picked and fades as the last is let go, and
// says how many to screen readers.
//
// Put it at the end of what scrolls, after the list: it sticks to the foot of
// the view, and at the very end it stands after the last row instead of over
// it. `place="over"` floats it over a whole pane (the list then keeps room:
// `room` on RowList), and "inline" is the small one in a sidebar.

import "./bars.css";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { useLeaveGhost } from "../lib/presence";
import { Icon, type IconName } from "./Icon";
import { Kbd } from "./Kbd";

/** The bar fades out in this long (the base step). */
const EXIT_MS = 140;
/** A count settles this long before it is said, so a held Shift+↓ is not read out row by row. */
const SAY_MS = 250;

interface PickBarProps {
  /** What the bar acts on, for screen readers: "Picked tasks". */
  label: string;
  /** How many are picked; the bar shows while it is more than none. */
  count: number;
  /** In place of "3 picked": what is being done ("Moving 2 of 5…"), or the view's own words. */
  says?: string;
  /** How many there are in all; offers "Pick all 40" while fewer are picked. */
  total?: number;
  onPickAll?: () => void;
  /** In place of "Pick all 40". */
  pickAllLabel?: string;
  /** Opens everything that can be done with them (Ctrl+K). */
  onAll?: () => void;
  onClear: () => void;
  /** The name of the button that lets go; "Let go" unless the view has its own words. */
  clearLabel?: string;
  /** Something is running: nothing else can be started. */
  busy?: boolean;
  place?: "foot" | "over" | "inline";
  /** Lifts the bar over what else is at the foot of the window (toasts), in pixels. */
  lift?: number;
  /** The bar's element, for the panels its actions open. */
  bar?: RefObject<HTMLDivElement | null>;
  /** `PickAction`s, and `PickDivider`s between groups of them. */
  children?: ReactNode;
}

/** What screen readers hear, a moment after it settles. */
function useSaid(text: string): string {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSaid(text), SAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return said;
}

export function PickBar(props: PickBarProps) {
  return props.count > 0 ? <Bar {...props} /> : null;
}

function Bar({ label, count, says, total, onPickAll, pickAllLabel, onAll, onClear, clearLabel = "Let go", busy = false, place = "foot", lift = 0, bar, children }: PickBarProps) {
  const own = useRef<HTMLDivElement>(null);
  const box = bar ?? own;
  useLeaveGhost(box, EXIT_MS, true);
  const words = says ?? `${count.toLocaleString()} picked`;
  const small = place === "inline";
  return (
    <div className={`ui-pickbar-place is-${place}`} style={lift > 0 ? { paddingBottom: lift } : undefined}>
      <div ref={box} role="toolbar" aria-label={label} aria-busy={busy || undefined} className={`ui-pickbar${small ? " is-inline" : ""}`}>
        <span className="ui-pickbar-count">{words}</span>
        {onPickAll && !busy && total !== undefined && count < total && <PickAction link label={pickAllLabel ?? `Pick all ${total.toLocaleString()}`} onPress={onPickAll} />}
        {children}
        {onAll && <PickAction label="All" quiet keys="Mod+K" disabled={busy} onPress={onAll} />}
        <button type="button" aria-label={clearLabel} title={`${clearLabel} (Esc)`} disabled={busy} className="ui-pickbar-x" onClick={onClear}>
          <Icon name="close" className="size-4" />
        </button>
      </div>
      <span role="status" className="sr-only">
        {useSaid(words)}
      </span>
    </div>
  );
}

interface PickActionProps {
  label: string;
  /** Its key, shown beside it. */
  keys?: string;
  icon?: IconName;
  /** Only the icon, with the label as its tooltip: for the small bar. */
  iconOnly?: boolean;
  danger?: boolean;
  quiet?: boolean;
  /** In the accent, for picking the rest. */
  link?: boolean;
  disabled?: boolean;
  onPress: () => void;
  /** For an action that opens a panel (a list to choose from): whether it is open. */
  open?: boolean;
  /** The panel, drawn over the bar beside its button. */
  children?: ReactNode;
}

/** One action in the bar, with its key and the panel it opens. */
export function PickAction({ label, keys, icon, iconOnly = false, danger, quiet, link, disabled, onPress, open, children }: PickActionProps) {
  return (
    <span className="ui-pickbar-slot">
      <button
        type="button"
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        aria-haspopup={open === undefined ? undefined : "dialog"}
        aria-expanded={open}
        disabled={disabled}
        onClick={onPress}
        className={`ui-pickbar-action${danger ? " is-danger" : ""}${quiet ? " is-quiet" : ""}${link ? " is-link" : ""}${iconOnly ? " is-icon" : ""}`}
      >
        {icon && <Icon name={icon} className="size-4" />}
        {!iconOnly && label}
        {keys && !iconOnly && <Kbd keys={keys} />}
      </button>
      {children}
    </span>
  );
}

export function PickDivider() {
  return <span aria-hidden="true" className="ui-pickbar-divider" />;
}
