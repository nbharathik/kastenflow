// A to-do that is due, among the notices at the bottom right: ticked, put off
// or left from here. It stays until it is answered; several stand behind one
// another. The same place asks once whether to be reminded at all.

import "./reminders.css";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { dayFrom, soonDay } from "../../lib/dates";
import { withoutDay } from "../../lib/repeat";
import { say } from "../../lib/say";
import type { TaskRow } from "../../lib/vault/types";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { Icon } from "../../ui/Icon";
import { useStamp } from "../workspace/revision";
import { useWorkspace } from "../workspace/store";
import { answer, done, later, lookAgain, toDay, tomorrow } from "./actions";
import { useReminders } from "./store";

/** "Due today at 14:00", "Due yesterday at 14:00", "Due Oct 2 at 14:00". */
export function dueWords(row: TaskRow, today: string): string {
  const day = soonDay(row.due!, today).replace(/^(?:Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase());
  return `Due ${day} at ${row.at}`;
}

export function ReminderPanel({ giveBack }: { giveBack: () => void }) {
  const due = useReminders((s) => s.due);
  const ask = useReminders((s) => s.ask);
  const stamp = useStamp("notes");
  const reminding = due.length > 0;
  // Ticked on its page, or by an agent: it is no reminder any more.
  useEffect(() => {
    if (reminding) void lookAgain();
  }, [stamp, reminding]);

  const first = due[0];
  if (first) return <DueCard key={`${first.path}:${first.due}:${first.at}:${first.text}`} row={first} more={due.length - 1} giveBack={giveBack} />;
  return ask ? <AskCard giveBack={giveBack} /> : null;
}

function DueCard({ row, more, giveBack }: { row: TaskRow; more: number; giveBack: () => void }) {
  const [picking, setPicking] = useState(false);
  const other = useRef<HTMLButtonElement>(null);
  const name = withoutDay(row.text);
  const when = dueWords(row, dayFrom());

  // Said once for each to-do as it comes to the front.
  useEffect(() => void say(`Reminder: ${name}. ${when}`), [name, when]);

  const press = (act: (row: TaskRow) => Promise<unknown>) => () => {
    // The button goes with the card: the keyboard goes back to where it was.
    giveBack();
    void act(row);
  };
  const close = () => {
    giveBack();
    useReminders.setState({ due: [] });
  };
  const next = () => useReminders.setState((s) => ({ due: [...s.due.slice(1), ...s.due.slice(0, 1)] }));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  return (
    <div role="group" aria-label="Reminder" className="kasten-toast kasten-reminder" onKeyDown={onKeyDown}>
      <div className="kasten-reminder-head">
        <Icon name="clock" className="kasten-reminder-mark size-4" />
        <div className="kasten-reminder-text">
          <button type="button" className="kasten-reminder-name" title={`Open “${row.title}”`} onClick={() => useWorkspace.getState().openPath(row.path)}>
            {name}
          </button>
          <div className="kasten-reminder-when">
            {when}
            {more > 0 && (
              <button type="button" className="kasten-toast-action" aria-label={`Show the next reminder, ${more} more`} onClick={next}>
                {more} more
              </button>
            )}
          </div>
        </div>
        <button type="button" aria-label={more > 0 ? "Dismiss all reminders" : "Dismiss"} className="kasten-toast-close" onClick={close}>
          <Icon name="close" className="size-3" />
        </button>
      </div>
      <div className="kasten-reminder-acts">
        <Button size="sm" onClick={press(done)}>
          Done
        </Button>
        <Button size="sm" tone="quiet" onClick={press(later)}>
          In an hour
        </Button>
        <Button size="sm" tone="quiet" onClick={press(tomorrow)}>
          Tomorrow
        </Button>
        {picking ? (
          <DateField
            autoFocus
            time
            clearable={false}
            value={`${row.due}T${row.at}`}
            label={`Another day for “${name}”`}
            className="ui-field kasten-reminder-day"
            onChange={(day) => day && press((one) => toDay(one, day))()}
            onLeave={(how) => {
              setPicking(false);
              if (how !== "blur") requestAnimationFrame(() => other.current?.focus());
            }}
          />
        ) : (
          <Button ref={other} size="sm" tone="quiet" onClick={() => setPicking(true)}>
            Another day
          </Button>
        )}
      </div>
    </div>
  );
}

const QUESTION = "Be reminded when a to-do with an hour is due?";

function AskCard({ giveBack }: { giveBack: () => void }) {
  useEffect(() => void say(QUESTION), []);
  const press = (yes: boolean) => () => {
    giveBack();
    void answer(yes);
  };
  return (
    <div role="group" aria-label="Reminders" className="kasten-toast">
      <div className="kasten-toast-text">{QUESTION}</div>
      <button type="button" className="kasten-toast-action" onClick={press(true)}>
        Remind me
      </button>
      <button type="button" className="kasten-toast-action is-quiet" onClick={press(false)}>
        Not now
      </button>
    </div>
  );
}
