// The small calendar on a day in a page's text. The keyboard starts on the
// day in the month; the first letter or digit typed goes to the field above it,
// which reads days as people write them. The parts are the day field's own
// (ui/DateField.tsx).

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createRoot } from "react-dom/client";

import { dayFrom, stampDay } from "../../../../lib/dates";
import { readTyped } from "../../../../lib/typed-day";
import { DayPanel, DaySays } from "../../../../ui/DateField";
import { DayPicker } from "../../../../ui/DayPicker";
import { usePrefs } from "../../../workspace/prefs";
import { linkHowOf, type LinkHow } from "../links";

export interface CalendarProps {
  /** The mention it stands on. */
  anchor: HTMLElement;
  day: string;
  onPick(day: string): void;
  onOpen(how: LinkHow): void;
  /** `back` when the keyboard should return to the text. */
  onClose(back: boolean): void;
}

export function DateCalendar({ anchor, day, onPick, onOpen, onClose }: CalendarProps) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const mention = useRef<HTMLElement | null>(anchor);
  const weekStart = usePrefs((s) => s.weekStart);
  // What is being typed; null while the field shows the day.
  const [draft, setDraft] = useState<string | null>(null);
  const typing = draft !== null && draft.trim() !== stampDay(day);
  const read = typing && draft.trim() ? readTyped(draft, { weekStart }) : null;

  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    // A press on the mention itself is the mention's: it closes this.
    const outside = (event: Event) => {
      const at = event.target as Node;
      if (!panel.current?.contains(at) && !anchor.contains(at)) close.current(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [anchor]);

  const toMonth = () => panel.current?.querySelector<HTMLElement>('.ui-day[tabindex="0"]')?.focus({ preventScroll: true });
  const onFieldKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") toMonth();
    else if (event.key === "Enter") {
      if (read) onPick(read.value);
      else if (!typing) onClose(true);
    } else return;
    event.preventDefault();
  };
  const onMonthKey = (event: KeyboardEvent) => {
    if (event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    setDraft(event.key);
    input.current?.focus({ preventScroll: true });
  };

  return (
    <DayPanel
      ref_={panel}
      id={id}
      label="Day in the text"
      anchor={mention}
      onEscape={() => onClose(true)}
      onBlur={(event) => {
        const to = event.relatedTarget as Node | null;
        // No target: the month was redrawn under the keyboard, or the window was left.
        if (to && !panel.current?.contains(to)) onClose(false);
      }}
    >
      <input
        ref={input}
        type="text"
        autoComplete="off"
        spellCheck={false}
        aria-label="Type a day"
        aria-describedby={`${id}-says`}
        aria-invalid={(typing && draft.trim() !== "" && !read) || undefined}
        className="ui-days-type"
        value={draft ?? stampDay(day)}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => draft === null && event.currentTarget.select()}
        onKeyDown={onFieldKey}
      />
      <DaySays id={`${id}-says`} text={draft?.trim() ?? ""} typing={typing} says={read?.says ?? null} time={false} />
      <div
        onKeyDown={onMonthKey}
        onClick={() => {
          // Another month was drawn over the day that had the keyboard.
          requestAnimationFrame(() => {
            if (panel.current && !panel.current.contains(document.activeElement)) toMonth();
          });
        }}
      >
        <DayPicker autoFocus label="Calendar" value={read?.value ?? day} onPick={onPick} />
      </div>
      <div className="ui-days-foot">
        <button type="button" className="ui-btn is-quiet is-sm" onClick={() => onPick(dayFrom(0))}>
          Today
        </button>
        <button type="button" className="ui-btn is-quiet is-sm" title="Open the journal on this day (Ctrl+click: new tab)" onClick={(event) => onOpen(linkHowOf(event))}>
          Open the day
        </button>
      </div>
    </DayPanel>
  );
}

/** Shows the calendar; returns how to take it away. */
export function mountCalendar(props: CalendarProps): () => void {
  const root = createRoot(document.createElement("div"));
  root.render(<DateCalendar {...props} />);
  return () => root.unmount();
}
