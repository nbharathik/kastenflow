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

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";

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
  /** Keeps the bar this far above the foot of the view, over what else is there (toasts), in pixels. */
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

/** Takes out keys, and then words that have an icon, until the bar fits on one line; "lines" says that it still does not. */
function fitBar(bar: HTMLElement): void {
  const line = () => {
    const parts = [...bar.children] as HTMLElement[];
    return parts.length < 2 || parts.every((part) => Math.abs(part.offsetTop + part.offsetHeight / 2 - (parts[0]!.offsetTop + parts[0]!.offsetHeight / 2)) < 8);
  };
  delete bar.dataset.tight;
  for (const step of ["keys", "icons", "lines"]) {
    if (line()) return;
    bar.dataset.tight = step;
  }
}

/** The tooltip of an action whose words are out of sight. */
function nameIfHidden(event: PointerEvent<HTMLElement> | FocusEvent<HTMLElement>): void {
  const button = event.currentTarget;
  const word = button.querySelector<HTMLElement>(".ui-pickbar-word");
  if (!word || button.dataset.tipTitle !== undefined) return;
  if (word.offsetWidth <= 1) button.title = word.textContent ?? "";
  else button.removeAttribute("title");
}

export function PickBar(props: PickBarProps) {
  return props.count > 0 ? <Bar {...props} /> : null;
}

function Bar({ label, count, says, total, onPickAll, pickAllLabel, onAll, onClear, clearLabel = "Let go", busy = false, place = "foot", lift = 0, bar, children }: PickBarProps) {
  const own = useRef<HTMLDivElement>(null);
  const box = bar ?? own;
  useLeaveGhost(box, EXIT_MS, true);
  // Letting go, or trashing what was picked, takes the button away that was pressed: the focus goes back to where it came from: to the list itself, as a button in one of its rows is hidden by now.
  const from = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      if (el?.contains(document.activeElement) && from.current?.isConnected) from.current.focus({ preventScroll: true });
    };
  }, [box]);
  // What stands in the window's corner makes room for the bar, and comes back when it goes, whatever took it away.
  useEffect(() => {
    const tell = () => window.dispatchEvent(new Event("kasten:corner"));
    tell();
    return tell;
  }, []);
  useLayoutEffect(() => {
    if (place !== "inline" && box.current) fitBar(box.current);
  });
  useEffect(() => {
    const around = box.current?.parentElement;
    if (place === "inline" || !around) return;
    const watch = new ResizeObserver(() => box.current && fitBar(box.current));
    watch.observe(around);
    return () => watch.disconnect();
  }, [box, place]);
  const onKeyDown = (event: KeyboardEvent) => {
    // An open panel takes Escape first.
    if (event.key !== "Escape" || event.defaultPrevented || busy || box.current?.querySelector('[aria-expanded="true"]')) return;
    event.preventDefault();
    onClear();
  };
  const words = says ?? `${count.toLocaleString()} picked`;
  const small = place === "inline";
  return (
    <div className={`ui-pickbar-place is-${place}`} style={lift > 0 ? { bottom: lift } : undefined}>
      <div
        ref={box}
        role="toolbar"
        aria-label={label}
        aria-busy={busy || undefined}
        className={`ui-pickbar${small ? " is-inline" : ""}`}
        onFocus={(event) => {
          const { relatedTarget } = event;
          if (relatedTarget instanceof HTMLElement && !event.currentTarget.contains(relatedTarget)) from.current = relatedTarget.closest<HTMLElement>("[data-list-keys]") ?? relatedTarget;
        }}
        onKeyDown={onKeyDown}
      >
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
        onPointerEnter={iconOnly ? undefined : nameIfHidden}
        onFocus={iconOnly ? undefined : nameIfHidden}
        className={`ui-pickbar-action${danger ? " is-danger" : ""}${quiet ? " is-quiet" : ""}${link ? " is-link" : ""}${iconOnly ? " is-icon" : ""}`}
      >
        {icon && <Icon name={icon} className="size-4" />}
        {!iconOnly && <span className="ui-pickbar-word">{label}</span>}
        {keys && !iconOnly && <Kbd keys={keys} />}
      </button>
      {children}
    </span>
  );
}

export function PickDivider() {
  return <span aria-hidden="true" className="ui-pickbar-divider" />;
}
