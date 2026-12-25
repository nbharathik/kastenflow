// The one field for a day. It is typed in, as people write days: "2 oct",
// "tomorrow", "next friday", "in 3 weeks", "2026-10-02", with a time where one
// is kept. What was understood stands under it before it is saved; what cannot
// be read is said, and nothing is saved for it. A small calendar is under it
// too: ↓ goes into it, a click picks.
//
// Enter or leaving the field saves, Escape leaves everything as it was. The
// field is a bare input: size and place are the caller's (`className`).

import "./kit.css";
import "./dates.css";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

import { boxOf } from "../features/browser/bounds";
import { useOccludes } from "../features/browser/occlusion";
import { usePrefs } from "../features/workspace/prefs";
import { useWorkspace } from "../features/workspace/store";
import { dayFrom, dayOf, movedValue } from "../lib/dates";
import { DAY_WORDS, DAY_WORD_LABELS, dayWordOf, type DayWord } from "../lib/day-words";
import { useLeaveGhost } from "../lib/presence";
import { say } from "../lib/say";
import { readTyped, shownDay, typedOver } from "../lib/typed-day";
import { besideButton, windowSize } from "../shell/menu-place";
import { DayPicker } from "./DayPicker";
import { keepTabInside } from "./focus-trap";
import { Kbd } from "./Kbd";
import { openLayer } from "./layers";

/** How the field was left; the grid around a cell moves on by it. */
export type DateLeave = "enter" | "pick" | "escape" | "next" | "previous" | "blur";

export interface DateFieldProps {
  /** `YYYY-MM-DD`, perhaps with a time, a time stamp or a day-word; "" for none. */
  value: string;
  /** Called once a day was understood and settled on; null when it was cleared. */
  onChange(value: string | null): void;
  /** The field's name for screen readers. */
  label: string;
  id?: string;
  /** Offers the words that move with today, for filters: all, or these. */
  words?: boolean | readonly DayWord[];
  /** A time may follow the day. */
  time?: boolean;
  /** "1 sep" is the last one, not the next: for a day something was made. */
  past?: boolean;
  /** With `past`: "31 dec" is the first one from this day on, where the last one is before it: for the end of a range. */
  after?: string | null;
  /** Whether the day can be taken away again; yes by default. */
  clearable?: boolean;
  placeholder?: string;
  /** The input's look; the kit's text field by default. */
  className?: string;
  /** Has the keyboard at once, with the calendar open: a cell being edited. */
  autoFocus?: boolean;
  /** The letter that opened it, which the typing goes on from. */
  seed?: string | null;
  disabled?: boolean;
  onLeave?(how: DateLeave): void;
  /** Left with text that is no day: nothing was saved, and a notice says so unless this does. The text is still in the field. */
  onUnread?(text: string): void;
  /** What stands beside the field in a form: the id of its help or error, whether it is wrong, whether it is needed. */
  describedBy?: string;
  invalid?: boolean;
  required?: boolean;
}

const EXIT_MS = 140;

const tellUnread = (text: string) => useWorkspace.getState().toast(`“${text}” is no day that can be read, so nothing was saved`, "failed");

export function DateField({ value, onChange, label, id, words = false, time = false, past = false, after = null, clearable = true, placeholder = "Add a day", className = "ui-field", autoFocus = false, seed = null, disabled, onLeave, onUnread = tellUnread, describedBy, invalid, required }: DateFieldProps) {
  const own = useId();
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const weekStart = usePrefs((s) => s.weekStart);
  const offered: readonly DayWord[] = words === true ? DAY_WORDS : words || [];
  const shown = shownDay(value, offered.length > 0);
  // What is being typed; null while the field shows its value.
  const [draft, setShownDraft] = useState<string | null>(seed);
  // The same at once, for a field that is taken away in the moment it is left.
  const pending = useRef<string | null>(seed);
  // What was already said to be no day.
  const told = useRef<string | null>(null);
  const setDraft = (text: string | null) => {
    told.current = null;
    pending.current = text;
    setShownDraft(text);
  };
  const [open, setOpen] = useState(autoFocus);
  const typing = draft !== null && draft.trim() !== shown;
  const typed = typing && draft.trim() ? readTyped(draft, { weekStart, words: offered.length > 0, time, past, after }) : null;
  const read = typed && typedOver(value, typed, time);
  const unread = typing && draft.trim() !== "" && read === null;

  /** Saves what was typed. False when it cannot be read: then nothing is saved. */
  const settle = (): boolean => {
    if (!typing) {
      setDraft(null);
      return true;
    }
    if (unread) return false;
    setDraft(null);
    if (read) {
      if (read.value !== value) onChange(read.value);
    } else if (clearable && value) onChange(null);
    return true;
  };
  /** Saves on the way out, or says that nothing was. */
  const finish = () => {
    if (settle() || told.current === draft) return;
    told.current = draft;
    onUnread(draft!.trim());
  };
  const latest = useRef(finish);
  useEffect(() => {
    latest.current = finish;
  });
  // A day typed in a row that is scrolled out of view, or in a panel that closes, is kept.
  useEffect(
    () => () => {
      if (pending.current !== null && pending.current !== seed) latest.current();
    },
    // Only as it goes away. The letter that opened it is nothing typed.
    [],
  );

  useLayoutEffect(() => {
    if (!autoFocus) return;
    input.current?.focus({ preventScroll: true });
    if (pending.current === null) input.current?.select();
    else input.current?.setSelectionRange(pending.current.length, pending.current.length);
  }, [autoFocus]);

  const leave = (how: DateLeave) => {
    setOpen(false);
    onLeave?.(how);
  };
  const pick = (next: string | null) => {
    setDraft(null);
    if ((next ?? "") !== value) onChange(next);
    input.current?.focus({ preventScroll: true });
    leave("pick");
  };
  const undo = () => {
    setDraft(null);
    if (panel.current?.contains(document.activeElement)) input.current?.focus({ preventScroll: true });
    leave("escape");
  };
  const onBlur = (event: FocusEvent) => {
    const to = event.relatedTarget as Node | null;
    if (to && (input.current === to || panel.current?.contains(to))) return;
    finish();
    leave("blur");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const busy = open || typing;
    if (event.key === "Escape" && busy) {
      event.preventDefault();
      event.stopPropagation();
      undo();
    } else if (event.key === "Enter" && busy) {
      event.preventDefault();
      event.stopPropagation();
      if (settle()) leave("enter");
      else setOpen(true);
    } else if (event.key === "ArrowDown" && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      if (open) panel.current?.querySelector<HTMLElement>('.ui-day[tabindex="0"]')?.focus({ preventScroll: true });
      else setOpen(true);
    } else if (event.key === "Tab" && onLeave && !event.altKey && !event.ctrlKey && !event.metaKey) {
      // A grid says itself where Tab goes.
      event.preventDefault();
      finish();
      leave(event.shiftKey ? "previous" : "next");
    }
  };

  return (
    <>
      <input
        ref={input}
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        role="combobox"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${own}-panel` : undefined}
        aria-describedby={open ? `${own}-says` : describedBy}
        aria-invalid={unread || invalid || undefined}
        aria-required={required}
        title={unread && !open ? `“${draft.trim()}” is no day that can be read, so nothing was saved` : undefined}
        placeholder={placeholder}
        className={`${className}${unread && !open ? " is-unread" : ""}`}
        value={draft ?? shown}
        onChange={(event) => {
          setDraft(event.target.value);
          setOpen(true);
        }}
        onClick={() => {
          if (!open) input.current?.select();
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
      {open && (
        <DayPanel ref_={panel} id={`${own}-panel`} label={label} anchor={input} onBlur={onBlur} onEscape={undo}>
          <DaySays id={`${own}-says`} text={draft?.trim() ?? ""} typing={typing} says={read?.says ?? null} time={time} />
          {offered.length > 0 && (
            <div className="ui-days-words" role="group" aria-label="Days that move with today">
              {offered.map((word) => (
                <button key={word} type="button" className="ui-chip" aria-pressed={dayWordOf(read?.value ?? value) === word} onClick={() => pick(word)}>
                  {DAY_WORD_LABELS[word]}
                </button>
              ))}
            </div>
          )}
          <DayPicker label="Calendar" value={dayOf(read?.value ?? value)} onPick={(day) => pick(movedValue(value, day))} />
          <div className="ui-days-foot">
            {!offered.includes("today") && (
              <button type="button" className="ui-btn is-quiet is-sm" onClick={() => pick(movedValue(value, dayFrom(0)))}>
                Today
              </button>
            )}
            {clearable && value && (
              <button type="button" className="ui-btn is-quiet is-sm ml-auto" onClick={() => pick(null)}>
                Clear
              </button>
            )}
          </div>
        </DayPanel>
      )}
    </>
  );
}

/** What the typed text means, or what can be typed. */
export function DaySays({ id, text, typing, says, time }: { id: string; text: string; typing: boolean; says: string | null; time: boolean }) {
  // Said once the typing pauses, so that a letter a time is not read out.
  const words = typing && text ? (says ?? "No day I can read") : null;
  useEffect(() => {
    if (!words) return;
    const timer = setTimeout(() => say(words, { about: "date-field" }), 500);
    return () => clearTimeout(timer);
  }, [words]);
  return (
    <p id={id} className={`ui-days-says${typing && text && !says ? " is-unread" : ""}`}>
      {!typing || !text ? (
        typing ? (
          "No day"
        ) : (
          `Type a day: 2 oct, tomorrow, in 3 weeks${time ? ", friday 15:00" : ""}`
        )
      ) : says ? (
        <>
          <span>{says}</span>
          <Kbd keys="Enter" />
        </>
      ) : (
        "That is no day I can read. Try 2 oct, next friday or 2026-10-02."
      )}
    </p>
  );
}

interface DayPanelProps {
  ref_: React.RefObject<HTMLDivElement | null>;
  id: string;
  label: string;
  anchor: React.RefObject<HTMLElement | null>;
  onBlur(event: FocusEvent): void;
  onEscape(): void;
  children: React.ReactNode;
}

/** The panel under the field, or under a day in a page's text, drawn at the top of the page so that no table or
 * list cuts it off. The field keeps the keyboard until ↓ is pressed. */
export function DayPanel({ ref_, id, label, anchor, onBlur, onEscape, children }: DayPanelProps) {
  const [spot, setSpot] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  useLeaveGhost(ref_, EXIT_MS, true);
  // Over a browser tab's page it would be hidden behind it.
  useOccludes(true, () => (ref_.current ? boxOf(ref_.current.getBoundingClientRect()) : null));
  // On top of the popup or dialog the field may be in: Escape is for this one alone.
  useEffect(() => {
    const layer = openLayer();
    return () => layer.close();
  }, []);
  const place = useCallback(() => {
    const [box, field] = [ref_.current, anchor.current];
    if (!box || !field) return;
    // Not its box on the screen, which is still growing as it comes.
    const next = besideButton(field.getBoundingClientRect(), { width: box.offsetWidth, height: box.scrollHeight }, windowSize(), "left");
    setSpot((was) => (was && was.left === next.left && was.top === next.top && was.maxHeight === next.maxHeight ? was : next));
  }, [anchor, ref_]);
  useLayoutEffect(() => {
    place();
    const grown = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (ref_.current) grown?.observe(ref_.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      grown?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [place, ref_]);
  return createPortal(
    <div
      ref={ref_}
      id={id}
      role="dialog"
      aria-label={`${label}: pick a day`}
      className="ui-days-panel"
      style={spot ? { left: spot.left, top: spot.top, maxHeight: spot.maxHeight } : { left: 0, top: 0, opacity: 0 }}
      // The keyboard stays in the field while the mouse is used here.
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
      onFocus={(event) => event.stopPropagation()}
      onBlur={(event) => {
        event.stopPropagation();
        onBlur(event);
      }}
      onKeyDown={(event) => {
        // Keys are for this panel, not for the table or list the field is in.
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          onEscape();
        } else keepTabInside(event, ref_.current);
      }}
      // React hands a portal's clicks to the parent; a row under it must not open.
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}
