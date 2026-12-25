// Says how the focus came here: in the quiet box the ring is only for Tab.
import "../../../ui/last-input";

import { useLayoutEffect, useRef, useState } from "react";

import { isAddress } from "../../../lib/address";
import { useWorkspace } from "../store";
import { INBOX, type Target } from "../../../capture/targets";
import { ThoughtRow } from "../../../capture/ThoughtRow";
import { useThought } from "../../../capture/use-thought";
import { keepRead } from "../keep-thought";
import { useReading } from "../reading";
import { useUnsent } from "../unsent";
import { editorKeys } from "../../shortcuts/editor-keys";
import { Icon } from "../../../ui/Icon";
import { Words } from "../../../ui/Words";

/** The most lines the box grows to before it scrolls. */
const MAX_ROWS = 10;

const LOUD = "rounded-xl px-3.5 py-2.5 shadow-card transition-shadow has-[:focus-visible]:[outline-offset:var(--focus-offset)] has-[:focus-visible]:[outline:var(--focus-ring)]";
/** Where a list has the keys and the box only waits: a stronger line shows that the cursor is in it, and after Tab the ring. */
const QUIET = "rounded-lg px-2.5 py-0.5 has-[:focus]:border-faint [[data-tabbed]_&]:has-[:focus]:[outline-offset:var(--focus-offset)] [[data-tabbed]_&]:has-[:focus]:[outline:var(--focus-ring)]";

interface CaptureProps {
  autoFocus?: boolean;
  project?: string | null;
  label?: string;
  className?: string;
  /** Small, without a shadow, and with a ring only after Tab. */
  quiet?: boolean;
  /** Esc in the box: the keys go back to what is under it. */
  onLeave?(): void;
}

/** A box to catch a thought, short or long. Enter keeps it in the
 * Inbox; Shift+Enter starts a new line; Ctrl+Enter keeps it and opens it, to
 * go on writing a page. Its first line becomes the title and the rest the
 * body. A web address is clipped: the page's article becomes the note. A day,
 * a tag, a to-do and a project are read from the words, and shown under them. */
export function Capture({ autoFocus = false, project = null, label = "Quick note", className = "mt-6", quiet = false, onLeave }: CaptureProps) {
  const [text, setText] = useUnsent(`capture ${project ?? ""}`);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const desktop = useWorkspace((s) => s.client?.kind === "vault");
  const clip = desktop && !project && isAddress(text);
  const long = text.includes("\n");
  const reading = useReading();
  const field = useThought({ text, setText, box, reading });

  // The box grows with its text, up to MAX_ROWS lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    const line = parseFloat(getComputedStyle(el).lineHeight) || 22;
    el.style.height = `${Math.min(el.scrollHeight, line * MAX_ROWS)}px`;
  }, [text]);

  const save = (open: boolean) => {
    const markdown = text.trim();
    if (!markdown || busy) return;
    setBusy(true);
    const here = project ? reading.projects.find((p) => p.slug === project) : undefined;
    const target: Target = here ? { kind: "project", ...here } : INBOX;
    void field
      .read()
      .then((thought) => keepRead(thought, { target, open }))
      .then((kept) => {
        // A note not kept stays in the box to try again (the notice says why).
        if (!kept) return;
        setText((now) => (now.trim() === markdown ? "" : now));
        field.reset();
      })
      .finally(() => {
        setBusy(false);
        box.current?.focus();
      });
  };

  return (
    <form
      className={`kasten-capture ${className} border border-line bg-canvas ${quiet ? QUIET : LOUD}`}
      onSubmit={(event) => {
        event.preventDefault();
        save(false);
      }}
    >
      <div className="flex items-start gap-2.5">
        <Icon name="bulb" className="mt-[7px] size-4 shrink-0 text-muted" />
        <textarea
          ref={box}
          rows={1}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            field.moved();
          }}
          onSelect={field.moved}
          onKeyDown={(e) => {
            if (field.onKeyDown(e)) return;
            if (e.key === "Escape" && onLeave && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              return onLeave();
            }
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            save(e.ctrlKey || e.metaKey);
          }}
          placeholder={quiet ? "Write a note, or paste a link" : desktop && !project ? "Write a note, [] for a to-do, or paste a link" : "Write a note, or [] for a to-do"}
          aria-label={label}
          data-capture-box=""
          disabled={busy}
          className={`min-h-8 min-w-0 flex-1 resize-none bg-transparent py-[5px] ${quiet ? "text-13" : "text-14"} leading-[22px] outline-none placeholder:text-muted`}
        />
        {clip && (
          <button type="submit" disabled={busy} className="mt-0.5 shrink-0 rounded-lg bg-accent px-2.5 py-1 text-13 font-semibold text-on-accent disabled:opacity-60">
            <Words room="Clip the page">{busy ? "Clipping…" : "Clip the page"}</Words>
          </button>
        )}
      </div>
      <ThoughtRow field={field} clips={clip} className="mb-1 mt-1 pl-[26px]" />
      {text.trim() && !clip && (
        <p className="kasten-capture-hint mt-1.5 flex flex-wrap gap-x-3 pl-[26px] text-12 text-muted">
          <span>
            <kbd>Enter</kbd> save
          </span>
          <span>
            <kbd>Shift+Enter</kbd> new line
          </span>
          <span>
            <kbd>{editorKeys("Ctrl+Enter")}</kbd> save and open{long ? " as a page" : ""}
          </span>
        </p>
      )}
    </form>
  );
}
