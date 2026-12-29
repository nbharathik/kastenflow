// A field for a program: its lines are counted at the left, its parts have their colours, and lines can be marked. The field itself is a
// plain text area under a painted copy of its words, so typing, picking, undo, the keyboard and a screen reader work as in any field,
// and Tab leaves it.

import { type KeyboardEvent, memo, type Ref, useImperativeHandle, useMemo, useRef } from "react";

import { pieces } from "./colours";

/** Something to say about a line, counted from 1. */
export interface LineMark {
  line: number;
  kind: "error" | "warning";
}
export interface CodeFieldHandle {
  /** Puts the caret on a line and brings it into sight. */
  goToLine(line: number): void;
}
export interface CodeFieldProps {
  value: string;
  onChange(code: string): void;
  marks?: readonly LineMark[];
  /** Words that stand behind the end of a line: what is wrong with it. */
  note?: { line: number; text: string };
  /** Ctrl+Enter (Cmd+Enter on a Mac). */
  onRun?(): void;
  label: string;
  /** The element that says what is wrong with the code. */
  describedBy?: string;
  invalid?: boolean;
  ref?: Ref<CodeFieldHandle>;
}

/** The height of a line and the room above the first, as animation-editor.css has them. */
const LINE = 20;
const ABOVE = 8;

const Painted = memo(function Painted({ code }: { code: string }) {
  const parts = useMemo(() => pieces(code), [code]);
  return (
    <>
      {parts.map(({ text, ink }, i) => (ink ? <span key={i} data-ink={ink}>{text}</span> : text))}
      {"\n"}
    </>
  );
});

const Numbers = memo(function Numbers({ lines }: { lines: number }) {
  return <>{Array.from({ length: lines }, (_, i) => i + 1).join("\n")}</>;
});

export function CodeField({ value, onChange, marks = [], note, onRun, label, describedBy, invalid, ref }: CodeFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const margin = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const all = value.split("\n");
  const lines = all.length;

  useImperativeHandle(
    ref,
    () => ({
      goToLine(line) {
        const node = field.current;
        if (!node) return;
        const all = node.value.split("\n");
        const at = Math.min(Math.max(line, 1), all.length) - 1;
        const from = all.slice(0, at).reduce((sum, words) => sum + words.length + 1, 0);
        node.focus({ preventScroll: true });
        node.setSelectionRange(from, from + all[at]!.length);
        node.scrollTop = Math.max(0, ABOVE + at * LINE - node.clientHeight / 2);
        node.scrollLeft = 0;
      },
    }),
    [],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      onRun?.();
      return;
    }
    // A new line begins as far in as the one before. It is typed, not set, so that the field's own undo knows of it.
    const node = event.currentTarget;
    const before = node.value.slice(node.value.lastIndexOf("\n", node.selectionStart - 1) + 1, node.selectionStart);
    const room = /^[ \t]*/.exec(before)![0] + (/[{([]\s*$/.test(before) ? "  " : "");
    if (room && !event.shiftKey && document.execCommand("insertText", false, `\n${room}`)) event.preventDefault();
  };

  return (
    <div className="kae-code">
      <div ref={margin} className="kae-margin" aria-hidden="true">
        <Numbers lines={lines} />
        {marks.map(({ line, kind }) => (line <= lines ? <i key={`${kind}${line}`} data-kind={kind} style={{ top: ABOVE + (line - 1) * LINE }} /> : null))}
      </div>
      <div className="kae-words">
        <div ref={paper} className="kae-paint" aria-hidden="true">
          <Painted code={value} />
          {note && note.line <= lines ? (
            <span className="kae-note" style={{ top: ABOVE + (note.line - 1) * LINE, left: `calc(${all[note.line - 1]!.length + 3}ch + 10px)` }}>
              {note.text}
            </span>
          ) : null}
        </div>
        <textarea
          ref={field}
          aria-label={label}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          wrap="off"
          data-autofocus=""
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onScroll={({ currentTarget: { scrollTop, scrollLeft } }) => {
            if (margin.current) margin.current.scrollTop = scrollTop;
            if (paper.current) paper.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
          }}
        />
      </div>
    </div>
  );
}
