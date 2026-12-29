// The Calendar by keys: the days are one stop in the Tab order, and the
// arrows go from day to day. Enter goes into a day, where ↑ and ↓ go through
// what is on it, and Esc comes back out. It listens on the window, so the
// keys work as soon as the calendar is there, before anything in it has the
// focus.

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { dayFrom } from "../../lib/dates";
import { freeKey, inFocusedPane, modalOpen } from "../../lib/keys";
import { usePrefs } from "../workspace/prefs";
import { calendarKey, dayAt } from "./grid-keys";
import type { Mode } from "./layout";

export interface GridKeyActions {
  mode: Mode;
  /** The day the keys are on. */
  current: string;
  /** Goes to a day, turning the page where it is not shown. */
  go(day: string): void;
  /** Shows all that is on the day, where its cell may not; false where everything is shown. */
  open(day: string): boolean;
  add(day: string): void;
  setMode(mode: Mode): void;
  hours(): void;
  plan(): void;
  /** A tag database's calendar has no agenda, hours or list of to-dos. */
  scoped: boolean;
}

const cellOf = (root: HTMLElement, day: string) => root.querySelector<HTMLElement>(`[role="gridcell"][data-day="${day}"]`);

/** What the arrows go through on a day: the bars over it, then its own buttons, also those among the hours. The marks are
 * left out, as Space ticks. */
function partsOf(root: HTMLElement, day: string): HTMLElement[] {
  const bars = [...root.querySelectorAll<HTMLElement>(".kasten-cal-bar")].filter((bar) => bar.dataset.from! <= day && day <= bar.dataset.to!);
  return [...bars, ...root.querySelectorAll<HTMLElement>(`[data-day="${day}"] :is(button:not(.ui-status-button), [role="button"])`)];
}

/** The part Enter goes to: the first thing on the day, or else its first button. */
const firstOf = (parts: readonly HTMLElement[]) => parts.find((part) => part.dataset.chip !== undefined) ?? parts[0];

/** Returns a way to give the focus to a day the keys go to: at once where they are on it already, or else once it is drawn. */
export function useGridKeys(root: RefObject<HTMLElement | null>, actions: GridKeyActions): (day: string) => void {
  const latest = useRef(actions);
  const wanted = useRef(false);
  /** What in the calendar had the focus last. */
  const held = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    latest.current = actions;
  });

  // After each drawing: the focus goes to the day asked for, and does not get lost with what had it (a to-do ticked or moved
  // away, a field closed).
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const lost = held.current !== null && !held.current.isConnected && (document.activeElement === null || document.activeElement === document.body);
    if (!wanted.current && !lost) return;
    const cell = cellOf(el, actions.current);
    if (!cell) return;
    wanted.current = false;
    held.current = cell;
    cell.focus();
  });

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onFocus = (event: FocusEvent) => {
      held.current = event.target as HTMLElement;
    };
    const onLeave = (event: FocusEvent) => {
      // To another part of the window, not away with what had it.
      if (event.relatedTarget && !el.contains(event.relatedTarget as Node)) held.current = null;
    };
    const onKey = (event: KeyboardEvent) => {
      if (!freeKey(event) || modalOpen() || !inFocusedPane(el)) return;
      const target = event.target instanceof Element && event.target !== document.body ? event.target : null;
      const { mode, current, go, open, add, setMode, hours, plan, scoped } = latest.current;
      const letter = usePrefs.getState().singleKeys ? calendarKey(event) : null;
      const take = (act: () => void) => {
        event.preventDefault();
        act();
      };
      // The list of to-dos without a day has keys of its own.
      if (target?.closest(".kasten-plan")) return letter === "plan" ? take(plan) : undefined;
      const pop = target?.closest<HTMLElement>(".kasten-cal-pop") ?? null;
      if (!pop && target?.closest('[role="dialog"], [role="menu"]')) return;

      const inside = target !== null && el.contains(target);
      const cell = inside ? target.closest<HTMLElement>("[data-day]") : null;
      const onDay = cell !== null && cell === target;
      // A bar lies over its days; it is the one the keys are on that counts, where it is one of them.
      const bar = inside ? target.closest<HTMLElement>(".kasten-cal-bar") : null;
      const over = bar && (bar.dataset.from! <= current && current <= bar.dataset.to! ? current : bar.dataset.from!);
      const day = cell?.dataset.day ?? over ?? current;
      const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

      if (pop || (inside && !onDay && (cell || bar))) {
        const parts = pop ? [...pop.querySelectorAll<HTMLElement>('button:not(.ui-status-button), [role="button"]')] : partsOf(el, day);
        const at = parts.indexOf(target as HTMLElement);
        const next = !plain ? undefined : event.key === "ArrowDown" ? parts[at + 1] : event.key === "ArrowUp" ? parts[Math.max(0, at - 1)] : event.key === "Home" ? parts[0] : event.key === "End" ? parts.at(-1) : undefined;
        if (next) return take(() => next.focus());
        // At the last one it stays, and does not go to another day.
        if (plain && /^(ArrowUp|ArrowDown|Home|End)$/.test(event.key)) return event.preventDefault();
        // The popup closes itself.
        if (pop) return;
        if (event.key === "Escape") return take(() => (day === current ? cellOf(el, day)?.focus() : go(day)));
      }
      if (onDay && plain && (event.key === "Enter" || event.key === " ")) return take(() => !open(day) && firstOf(partsOf(el, day))?.focus());

      // The hours scroll by the arrows once they have the focus; what is outside this pane keeps its own.
      const elsewhere = target !== null && (target.matches(".kasten-cal-hours") || !(el.closest(".kasten-pane") ?? el).contains(target));
      const to = elsewhere ? null : dayAt(event, day, mode, usePrefs.getState().weekStart);
      if (to) return take(() => go(to));
      if (!letter) return;
      if (letter === "today") take(() => go(dayFrom(0)));
      else if (letter === "add") take(() => add(day));
      else if (letter === "hours" || letter === "plan") {
        if (mode === "week" && !scoped) take(letter === "hours" ? hours : plan);
      } else if (letter !== "agenda" || !scoped) take(() => setMode(letter));
    };
    el.addEventListener("focusin", onFocus);
    el.addEventListener("focusout", onLeave);
    window.addEventListener("keydown", onKey);
    return () => {
      el.removeEventListener("focusin", onFocus);
      el.removeEventListener("focusout", onLeave);
      window.removeEventListener("keydown", onKey);
    };
  }, [root]);

  return (day) => {
    if (day === latest.current.current && root.current) cellOf(root.current, day)?.focus();
    else wanted.current = true;
  };
}
