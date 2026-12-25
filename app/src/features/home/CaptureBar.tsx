// Home's one line to write, find or ask. Enter keeps what you typed in the
// Inbox, or, behind "[]", as a to-do in today's journal; what is understood of
// it shows below. What has such a name in the vault is listed under it: ↓ and
// Enter open that instead. Ctrl+Shift+Enter asks the assistant, Ctrl+Enter
// keeps it and opens it, to go on writing, Shift+Enter starts a new line. The
// right end always says what Enter will do. A web address is clipped as a
// page. A "/" at the start lists the things Home can start instead, and ↓ on
// the last line goes on into the lists.

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ThoughtRow } from "../../capture/ThoughtRow";
import { INBOX, JOURNAL } from "../../capture/targets";
import { useThought } from "../../capture/use-thought";
import { isAddress } from "../../lib/address";
import { lazyNow } from "../../lib/lazy-now";
import { useShell } from "../../lib/store";
import { openMenuHandlers } from "../../shell/open-menu";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Kbd } from "../../ui/Kbd";
import { Words } from "../../ui/Words";
import { editorKeys } from "../shortcuts/editor-keys";
import { useReading } from "../workspace/reading";
import { howFrom, useWorkspace, type OpenHow } from "../workspace/store";
import { undoStep, useUndo } from "../workspace/undo";
import { useUnsent } from "../workspace/unsent";
import { matchingActions, slashActions, type HomeAction } from "./actions";
import type { Found } from "./find";
import { intoLists } from "./roving";

/** Looks as something is typed; what it needs for that is fetched with the first letter. */
const Finder = lazyNow(() => import("./Finder").then((m) => m.Finder));

/** The most lines the field grows to before it scrolls. */
const MAX_ROWS = 6;

const NOTHING: readonly Found[] = [];

/** Something kept that may have been meant as a search: few words, and no to-do. */
const mayBeSearch = (text: string) => !text.includes("\n") && text.split(/\s+/).length <= 4 && !isAddress(text);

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
  const lookable = slash === null && !todo && !isAddress(text) && field.suggestions.length === 0;
  const [all, setAll] = useState(NOTHING);
  const found = lookable && text.trim() !== "" ? all : NOTHING;
  /** The one the arrows are on; -1 while Enter keeps what was typed. */
  const [on, setOn] = useState(-1);
  const picked = found[on] ?? null;
  /** What was just kept, as long as it can be looked for instead. */
  const [kept, setKept] = useState<{ text: string; step: number } | null>(null);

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
    const thoughtIsTodo = todo;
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
        const step = useUndo.getState().done.at(-1);
        if (kept && !open && !thoughtIsTodo && mayBeSearch(markdown) && step) setKept({ text: markdown, step: step.id });
        setBusy(false);
      });
  };

  const ask = () => {
    const question = text.trim();
    if (!question || busy) return;
    setText("");
    field.reset();
    void import("./ask").then((m) => m.askAssistant(question)).catch(() => {
      setText((now) => now || question);
      useWorkspace.getState().toast("The assistant could not be opened. Try again", "failed");
    });
  };

  const openFound = (one: Found, how: OpenHow) => {
    setText("");
    setOn(-1);
    useWorkspace.getState().openPath(one.path, how);
  };

  const search = (words: string) => useShell.getState().setPalette(true, words);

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
            setOn(-1);
            setKept(null);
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
            const plain = !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
            if (found.length > 0 && plain && (event.key === "ArrowDown" ? on < found.length - 1 && !text.slice(event.currentTarget.selectionEnd).includes("\n") : event.key === "ArrowUp" && on >= 0)) {
              event.preventDefault();
              setOn(on + (event.key === "ArrowDown" ? 1 : -1));
              return;
            }
            if (picked && event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setOn(-1);
              return;
            }
            if (picked && event.key === "Enter") {
              event.preventDefault();
              openFound(picked, howFrom(event));
              return;
            }
            if (event.key === "ArrowDown" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !text.slice(event.currentTarget.selectionEnd).includes("\n")) {
              if (intoLists(event.currentTarget)) event.preventDefault();
              return;
            }
            const strong = event.ctrlKey || event.metaKey;
            if (event.key !== "Enter" || (event.shiftKey && !strong)) return;
            event.preventDefault();
            if (strong && event.shiftKey) ask();
            else save(strong);
          }}
          placeholder="Write, find or ask. [] makes a to-do, / lists actions"
          aria-label="Quick note"
          aria-autocomplete="list"
          aria-controls={options.length > 0 ? list : found.length > 0 ? `${list}-found` : undefined}
          aria-activedescendant={options.length > 0 ? `${list}-${current}` : picked ? `${list}-found-${on}` : undefined}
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
                <Kbd keys="Enter" /> {picked ? "opens it" : todo ? "to-do for today's journal" : "to the Inbox"}
                {!picked && (
                  <span className="kasten-home-capture-open">
                    <Kbd keys={editorKeys("Ctrl+Shift+Enter")} /> asks
                  </span>
                )}
              </span>
          )
        )}
      </form>
      {options.length === 0 && <ThoughtRow field={field} clips={clip} className="kasten-home-capture-row" />}
      {lookable && text.trim() !== "" && <Finder text={text} onFound={setAll} />}
      {found.length > 0 && (
        <ul id={`${list}-found`} role="listbox" aria-label="In your notes" className="kasten-home-slash">
          {found.map((one, i) => (
            <li
              key={one.path}
              id={`${list}-found-${i}`}
              role="option"
              aria-selected={i === on}
              // The press, not the click: the field keeps its focus until it opens.
              onMouseDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                openFound(one, howFrom(event));
              }}
              className="kasten-home-slash-item"
              {...openMenuHandlers(one.path)}
            >
              <IconOrEmoji icon={one.icon} />
              <span className="min-w-0 flex-1 truncate">{one.title}</span>
              {one.kind && <span className="text-12 text-muted">{one.kind}</span>}
            </li>
          ))}
        </ul>
      )}
      {kept && text === "" && (
        <p className="kasten-home-instead" role="status">
          Looking for something?{" "}
          <button
            type="button"
            className="kasten-dash-link"
            onClick={() => {
              setKept(null);
              void undoStep(kept.step);
              search(kept.text);
            }}
          >
            Search for “{kept.text}” instead
          </button>
        </p>
      )}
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
