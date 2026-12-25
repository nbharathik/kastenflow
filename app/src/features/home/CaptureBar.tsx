// Home's one line to write something down. Enter keeps what you typed in the
// Inbox, or, behind "[]", as a to-do in today's journal; what is understood of
// it shows below. Shift+Enter starts a new line, and
// Ctrl+Enter keeps it and opens it, to go on writing. A web address is clipped
// as a page. A "/" at the start lists the things Home can start instead, and ↓
// goes on into the lists.

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ThoughtRow } from "../../capture/ThoughtRow";
import { INBOX, JOURNAL } from "../../capture/targets";
import { useThought } from "../../capture/use-thought";
import { isAddress } from "../../lib/address";
import { Icon } from "../../ui/Icon";
import { Kbd } from "../../ui/Kbd";
import { Words } from "../../ui/Words";
import { editorKeys } from "../shortcuts/editor-keys";
import { useReading } from "../workspace/reading";
import { useWorkspace } from "../workspace/store";
import { useUnsent } from "../workspace/unsent";
import { matchingActions, slashActions, type HomeAction } from "./actions";
import { intoLists } from "./roving";

/** The most lines the field grows to before it scrolls. */
const MAX_ROWS = 6;

export function CaptureBar() {
  const [text, setText] = useUnsent("capture home");
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useId();
  const desktop = useWorkspace((s) => s.client?.kind === "vault");
  const clip = desktop && isAddress(text);
  const slash = text.startsWith("/") && !text.includes("\n") ? text.slice(1) : null;
  const options = useMemo(() => (slash === null ? [] : matchingActions(slashActions(), slash)), [slash]);
  const reading = useReading();
  const field = useThought({ text, setText, box, reading });
  const todo = field.thought?.todo ?? false;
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
    if (!markdown || busy) return;
    const reading = field.read();
    // A page takes a while to fetch, so its address stays in sight. A thought leaves the field at once, for the next one.
    if (clip) setBusy(true);
    else {
      setText("");
      field.reset();
    }
    void Promise.all([import("../workspace/keep-thought"), reading])
      .then(([{ keepRead }, thought]) => keepRead(thought, { open, target: thought.todo ? JOURNAL : INBOX }))
      .catch(() => null) // Its code did not load: as when the vault refuses it, the words come back.
      .then((kept) => {
        if (clip && kept) {
          setText("");
          field.reset();
        }
        // A thought not kept comes back to try again (the notice says why), before what was typed meanwhile.
        if (!clip && !kept) setText((now) => (now.trim() ? `${markdown}\n${now}` : markdown));
        setBusy(false);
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
        <Icon name={todo ? "todo" : "compose"} className="kasten-home-capture-icon size-4" />
        <textarea
          ref={box}
          rows={1}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setAsked(0);
            field.moved();
          }}
          onSelect={field.moved}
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
            // The places it offers and then the lines below come first; on the last line ↓ goes on into the lists.
            if (field.onKeyDown(event)) return;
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
          readOnly={busy}
          className="kasten-home-capture-text"
        />
        {clip ? (
          <button type="submit" disabled={busy} className="ui-btn is-primary is-sm">
            <Words room="Clip the page">{busy ? "Clipping…" : "Clip the page"}</Words>
          </button>
        ) : (
          text.trim() !== "" &&
          options.length === 0 && (
              <span className="kasten-home-capture-hint" aria-hidden="true">
                <Kbd keys="Enter" /> {todo ? "to-do for today's journal" : "to the Inbox"}
                <span className="kasten-home-capture-open">
                  <Kbd keys={editorKeys("Ctrl+Enter")} /> and open
                </span>
              </span>
          )
        )}
      </form>
      {options.length === 0 && <ThoughtRow field={field} clips={clip} className="kasten-home-capture-row" />}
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
