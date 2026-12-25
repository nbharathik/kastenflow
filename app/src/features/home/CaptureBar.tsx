// Home's field for a quick note: the one control Home leads with. Enter keeps
// what you typed in the Inbox, Shift+Enter starts a new line, and
// Ctrl+Enter keeps it and opens it, to go on writing. A web address is clipped
// as a page. A "/" at the start lists the things Home can start instead.

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ThoughtRow } from "../../capture/ThoughtRow";
import { useThought } from "../../capture/use-thought";
import { isAddress } from "../../lib/address";
import { useDraft } from "../../lib/use-draft";
import { Icon } from "../../ui/Icon";
import { Kbd } from "../../ui/Kbd";
import { editorKeys } from "../shortcuts/editor-keys";
import { useReading } from "../workspace/reading";
import { useWorkspace } from "../workspace/store";
import { matchingActions, slashActions, type HomeAction } from "./actions";

/** The most lines the field grows to before it scrolls. */
const MAX_ROWS = 6;

/** Not the start of an action, which means nothing later. */
const isNote = (text: string) => !text.startsWith("/");

export function CaptureBar() {
  const [text, setText] = useDraft("home", isNote);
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
      .then(([{ keepRead }, thought]) => keepRead(thought, { open }))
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
        <Icon name="bulb" className="kasten-home-capture-icon size-4" />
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
            if (field.onKeyDown(event) || event.key !== "Enter" || event.shiftKey) return;
            event.preventDefault();
            save(event.ctrlKey || event.metaKey);
          }}
          placeholder="Write a note, or / for actions"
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
            {busy ? "Clipping…" : "Clip the page"}
          </button>
        ) : (
          text.trim() !== "" &&
          options.length === 0 && (
            <span className="kasten-home-capture-hint" aria-hidden="true">
              <Kbd keys="Enter" /> save
              <Kbd keys={editorKeys("Ctrl+Enter")} /> open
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
