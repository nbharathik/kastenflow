// Writing on the board: a sticky's text in a text area, and one-line fields
// for a section's label, a link's address and an edge's label. Letting go
// (leaving the field) saves; Escape saves too, except in one-line fields
// where it puts the old text back. A field that goes away while written in
// (the board closes, another view opens) saves what it holds, and one that is
// open while everything is being saved (the app closes, an update) is saved as
// it is and stays open.

import { useContext, useEffect, useRef, useState } from "react";

import { BoardContext, useBoard } from "../context";
import { takeAhead } from "../state/by-keys";

/** The text typed in a field, saved when the field goes away before it was
 * (`save`), and while it is open whenever the board is asked to (`put`). An
 * unchanged field saves nothing, so React's trial unmount in development
 * does not end the writing. */
function useTyped(initial: string, done: { current: boolean }, save: (text: string) => void, put: (text: string) => void) {
  const board = useContext(BoardContext);
  const opened = useRef(initial);
  const typed = useRef(initial);
  /** The text the board has. */
  const kept = useRef(initial);
  const latest = useRef({ save, put });
  useEffect(() => {
    latest.current = { save, put };
  });
  useEffect(() => {
    const waiting = () => !done.current && typed.current !== kept.current;
    const close = board?.words.open({
      waiting,
      text: () => typed.current,
      write() {
        if (!waiting()) return;
        kept.current = typed.current;
        latest.current.put(typed.current);
      },
    });
    return () => {
      close?.();
      if (done.current || typed.current === kept.current) return;
      done.current = true;
      latest.current.save(typed.current);
    };
  }, [board, done]);
  /** What the field had when it was opened, when the board has something else by now: for giving up what was typed. */
  const before = () => (kept.current === opened.current ? null : opened.current);
  const type = (text: string) => {
    typed.current = text;
    board?.words.typed();
  };
  return { type, before };
}

/** Leaves the field for the board, so the board's keys work again. */
function backToBoard(el: HTMLElement | null) {
  el?.closest<HTMLElement>(".kasten-board")?.focus();
}

/** `onPut` takes what is typed while the field stays open. `onTab`, when
 * given, saves and grows the mind map: Tab adds a child. `onNext`, when given,
 * saves and goes on with the next one: Ctrl+Enter, once something is written. */
export function StickyEditor({ text, onDone, onPut, onTab, onNext }: { text: string; onDone: (text: string) => void; onPut: (text: string) => void; onTab?: () => void; onNext?: () => void }) {
  const [value, setValue] = useState(text);
  const [opened] = useState(text);
  const field = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const board = useContext(BoardContext);
  const { type, before } = useTyped(text, done, onDone, onPut);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    // What was typed while this field was being made goes before what is typed in it since.
    const later = setTimeout(() => {
      const ahead = board ? takeAhead(board) : "";
      if (!ahead) return;
      const all = `${ahead}${el.value}`;
      setValue(all);
      type(all);
    }, 0);
    return () => clearTimeout(later);
    // Once, as the field opens.
  }, []);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    // Nothing typed: what the board has by now stays, as somebody may have written there meanwhile.
    onDone(value === opened && before() === null ? text : value);
  };
  return (
    <textarea
      ref={field}
      value={value}
      aria-label="Sticky text"
      placeholder="Write something…"
      className="kasten-sticky-editor nodrag nowheel nopan"
      onChange={(e) => {
        setValue(e.target.value);
        type(e.target.value);
      }}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          finish();
          backToBoard(field.current);
          if (e.key === "Enter" && value.trim()) onNext?.();
        } else if (e.key === "Tab" && !e.shiftKey && onTab) {
          e.preventDefault();
          finish();
          backToBoard(field.current);
          onTab();
        }
      }}
    />
  );
}

interface LineEditorProps {
  text: string;
  label: string;
  placeholder?: string;
  className?: string;
  onDone: (text: string | null) => void;
  /** Takes what is typed while the field stays open. */
  onPut: (text: string) => void;
}

/** A one-line field: Enter saves, Escape gives up. `onDone` gets null when
 * nothing should change. */
export function LineEditor({ text, label, placeholder, className = "", onDone, onPut }: LineEditorProps) {
  const [value, setValue] = useState(text);
  const [opened] = useState(text);
  const field = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const board = useContext(BoardContext);
  const { type, before } = useTyped(text, done, onDone, onPut);
  useEffect(() => {
    const el = field.current;
    el?.focus();
    el?.select();
    // Typed while a new section was being made: it is its name.
    const later = setTimeout(() => {
      const ahead = board && el ? takeAhead(board).replace(/\n/g, " ") : "";
      if (!ahead) return;
      const all = el!.value === opened ? ahead : `${ahead}${el!.value}`;
      setValue(all);
      type(all);
    }, 0);
    return () => clearTimeout(later);
    // Once, as the field opens.
  }, []);
  const finish = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(keep ? value : before());
  };
  return (
    <input
      ref={field}
      value={value}
      aria-label={label}
      placeholder={placeholder}
      className={`kasten-line-editor nodrag nopan ${className}`}
      onChange={(e) => {
        setValue(e.target.value);
        type(e.target.value);
      }}
      onBlur={() => finish(value !== opened)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          finish(value !== opened);
          backToBoard(field.current);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
          backToBoard(field.current);
        }
      }}
    />
  );
}

/** Stops writing without saving anything (the field's text is kept by `onDone`). */
export function useStopEditing() {
  const board = useBoard();
  return () => board.store.setState({ editing: null });
}
