// Home's one line to write something down. Enter keeps what you typed as a
// card in the Inbox, or, behind "[]", as a to-do in today's journal; a day at
// a to-do's end shows as a chip before that. Shift+Enter starts a new line, and
// Ctrl+Enter keeps it and opens it, to go on writing. A web address is clipped
// as a page. A "/" at the start lists the things Home can start instead, and ↓
// goes on into the lists.

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { isAddress } from "../../lib/address";
import { longDay, soonDay } from "../../lib/dates";
import { useToday } from "../../lib/use-today";
import { Icon } from "../../ui/Icon";
import { Kbd } from "../../ui/Kbd";
import { editorKeys } from "../shortcuts/editor-keys";
import { captureThought } from "../workspace/capture";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { clipOrKeep } from "../workspace/views/clip";
import { matchingActions, slashActions, type HomeAction } from "./actions";
import { keepTodo } from "./keep-todo";
import { intoLists } from "./roving";
import { readTyped } from "./typed-line";

/** The most lines the field grows to before it scrolls. */
const MAX_ROWS = 6;

export function CaptureBar() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(0);
  /** The line whose day was turned down; typing on asks again. */
  const [plain, setPlain] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useId();
  const desktop = useWorkspace((s) => s.client?.kind === "vault");
  const weekStart = usePrefs((s) => s.weekStart);
  const today = useToday();
  // Read again at midnight: "tomorrow" is another day then.
  const line = useMemo(() => readTyped(text, { weekStart, plain: plain === text.trim() }), [text, weekStart, plain, today]);
  const day = line.kind === "todo" ? line.todo.day : null;
  const clip = desktop && isAddress(text);
  const slash = text.startsWith("/") && !text.includes("\n") ? text.slice(1) : null;
  const options = useMemo(() => (slash === null ? [] : matchingActions(slashActions(), slash)), [slash]);
  const current = Math.max(0, Math.min(asked, options.length - 1));

  // The field grows with its text, up to MAX_ROWS lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    const line = parseFloat(getComputedStyle(el).lineHeight) || 20;
    el.style.height = `${Math.min(el.scrollHeight, line * MAX_ROWS)}px`;
  }, [text]);

  const save = (open: boolean) => {
    const markdown = text.trim();
    if (!markdown || busy || (line.kind === "todo" && !line.todo.text)) return;
    setBusy(true);
    const done: Promise<unknown> = clip ? clipOrKeep(markdown) : line.kind === "todo" ? keepTodo(line.todo, { open }) : captureThought(markdown, { open, undo: true });
    void done
      .then((kept) => {
        // A thought not kept stays in the field to try again (the notice says why).
        if (kept) setText((now) => (now.trim() === markdown ? "" : now));
      })
      .finally(() => {
        setBusy(false);
        box.current?.focus();
      });
  };

  const run = (action: HomeAction) => {
    setText("");
    setAsked(0);
    action.run();
  };

  return (
    <div className="kasten-home-capture-wrap">
      <form
        className="kasten-home-capture"
        onSubmit={(event) => {
          event.preventDefault();
          save(false);
        }}
      >
        <Icon name={line.kind === "todo" ? "todo" : "compose"} className="kasten-home-capture-icon size-4" />
        <textarea
          ref={box}
          rows={1}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setAsked(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (options.length > 0) {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setAsked((current + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
              } else if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                run(options[current]!);
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setText("");
              }
              return;
            }
            // On the last line there is nowhere further down in the field.
            if (event.key === "ArrowDown" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !text.slice(event.currentTarget.selectionEnd).includes("\n")) {
              if (intoLists(event.currentTarget)) event.preventDefault();
              return;
            }
            if (event.key !== "Enter" || event.shiftKey) return;
            event.preventDefault();
            save(event.ctrlKey || event.metaKey);
          }}
          placeholder="Write something down. [] makes a to-do, / lists actions"
          aria-label="Quick note"
          aria-autocomplete="list"
          aria-controls={options.length > 0 ? list : undefined}
          aria-activedescendant={options.length > 0 ? `${list}-${current}` : undefined}
          data-capture-box=""
          disabled={busy}
          className="kasten-home-capture-text"
        />
        {clip ? (
          <button type="submit" disabled={busy} className="ui-btn is-primary is-sm">
            {busy ? "Clipping…" : "Clip the page"}
          </button>
        ) : (
          text.trim() !== "" &&
          options.length === 0 && (
            <>
              {day && line.kind === "todo" && (
                <span className="kasten-home-capture-day" title={longDay(day)}>
                  {soonDay(day, today)}
                  {line.todo.time && ` ${line.todo.time}`}
                  <button
                    type="button"
                    aria-label="Not a day: keep the words"
                    title="Not a day: keep the words"
                    onClick={() => {
                      setPlain(text.trim());
                      box.current?.focus();
                    }}
                  >
                    <Icon name="close" className="size-3" />
                  </button>
                </span>
              )}
              <span className="kasten-home-capture-hint" aria-live="polite">
                <Kbd keys="Enter" /> {line.kind === "todo" ? "to-do for today's journal" : "to the Inbox"}
                <span className="kasten-home-capture-open">
                  <Kbd keys={editorKeys("Ctrl+Enter")} /> and open
                </span>
              </span>
            </>
          )
        )}
      </form>
      {options.length > 0 && (
        <ul id={list} role="listbox" aria-label="Actions" className="kasten-home-slash">
          {options.map((action, i) => (
            <li
              key={action.id}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === current}
              // The press, not the click: the field keeps its focus until the action runs.
              onMouseDown={(event) => {
                event.preventDefault();
                run(action);
              }}
              onMouseMove={() => i !== current && setAsked(i)}
              className="kasten-home-slash-item"
            >
              <Icon name={action.icon} className="size-4 text-muted" />
              <span className="min-w-0 flex-1 truncate">{action.label}</span>
              {action.keys && <Kbd keys={action.keys} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
