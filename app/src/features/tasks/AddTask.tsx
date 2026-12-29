// The line at the end of a group: type the next one, then Enter. The "+" in the
// group's header opens it, and left empty it goes again. A day at the end of
// the words shows as a chip before it is saved.

import { useEffect, useRef } from "react";

import { soonDay } from "../../lib/dates";
import { readTodoLine } from "../../lib/todo-line";
import { Icon } from "../../ui/Icon";
import { leftEmpty } from "../../ui/last-input";
import { Said } from "../../ui/Said";
import { usePrefs } from "../workspace/prefs";
import { useUnsent } from "../workspace/unsent";
import { addTask, type AddTo } from "./add";

interface Props {
  /** The group's name, for screen readers. */
  name: string;
  to: AddTo;
  today: string;
  /** Changes when the cursor is wanted here; 0 when it is not. */
  wanted: number;
  /** The cursor has come. */
  onHere(): void;
  /** Left: by Escape or ↑, `back` to the list, or for something else with nothing written. */
  onLeave(back: boolean): void;
  /** What it is called among the rows of its list, with which it glides. */
  flip?: string;
}

/** Under which name the words of a group's line are kept. */
export const lineName = (name: string, to: AddTo): string => `task ${to.path ?? to.project ?? to.day ?? to.status ?? ""} ${name}`;

export function AddTask({ name, to, today, wanted, onHere, onLeave, flip }: Props) {
  const [text, setText] = useUnsent(lineName(name, to));
  const input = useRef<HTMLInputElement>(null);
  const weekStart = usePrefs((s) => s.weekStart);
  const line = readTodoLine(text, { weekStart });
  const day = text ? (line.day ?? to.day ?? null) : null;
  useEffect(() => {
    if (wanted === 0) return;
    input.current?.focus({ preventScroll: true });
    input.current?.scrollIntoView?.({ block: "nearest" });
    onHere();
  }, [wanted, onHere]);
  return (
    <form
      className="kasten-tasks-add"
      data-flip={flip}
      onSubmit={(event) => {
        event.preventDefault();
        if (!line.text) return;
        // The field is free for the next one at once; what could not be saved comes back into it.
        setText("");
        void addTask(line, to).then((added) => {
          if (!added) setText((now) => now || text);
        });
      }}
    >
      <Icon name="plus" className="size-3.5" />
      <input
        ref={input}
        value={text}
        placeholder="Type the next one, then Enter"
        aria-label={name ? `Add a to-do in ${name}` : "Add a to-do"}
        onChange={(event) => setText(event.target.value)}
        onFocus={onHere}
        onBlur={(event) => leftEmpty(event.currentTarget, () => onLeave(false))}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !(event.key === "Escape" || (event.key === "ArrowUp" && !text))) return;
          event.preventDefault();
          event.stopPropagation();
          onLeave(true);
        }}
      />
      {day && (
        <Said about="day" first className="kasten-tasks-day">
          {soonDay(day, today)}
          {line.time && ` ${line.time}`}
        </Said>
      )}
    </form>
  );
}
