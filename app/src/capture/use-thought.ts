// A field that takes a thought: what its words mean now, what was left as
// words, and the tag or project a mark being typed may become. The row under
// the field (ThoughtRow) shows it.

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type RefObject } from "react";

import type { Thought, ThoughtPart } from "../lib/read-thought";
import { loadReader, readerNow, type Reader } from "./reader";
import type { Known, Suggestion } from "./suggest";

export interface Reading extends Known {
  weekStart: number;
}

interface Options {
  text: string;
  setText(text: string): void;
  box: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  reading: Reading;
  /** The field takes to-dos only. */
  todo?: boolean;
}

export interface ThoughtField {
  parts: readonly ThoughtPart[];
  suggestions: readonly Suggestion[];
  /** The suggestion the arrows are on; -1 while none is chosen. */
  active: number;
  /** What is understood as it stands; null while the field is empty or the reader is on its way. */
  thought: Thought | null;
  /** What is typed, read again now: midnight may have passed since the last letter. Waits for the reader. */
  read(): Promise<Thought>;
  /** Draws the parts, once the reader is there. */
  Row: Reader["UnderstoodRow"] | null;
  /** Leaves the part as the words it was. */
  leave(part: ThoughtPart): void;
  accept(suggestion: Suggestion): void;
  /** Keys of the row, first: whether it took the key. */
  onKeyDown(event: KeyboardEvent): boolean;
  /** Call after the caret moved or the text changed. */
  moved(): void;
  /** Forgets what was left as words, for the next thought. */
  reset(): void;
}

const NONE: ReadonlySet<string> = new Set();
const NO_PARTS: readonly ThoughtPart[] = [];

export function useThought({ text, setText, box, reading, todo = false }: Options): ThoughtField {
  const [off, setOff] = useState(NONE);
  const [caret, setCaret] = useState(0);
  const [asked, setAsked] = useState(-1);
  /** The text whose suggestions were sent away with Escape. */
  const [closed, setClosed] = useState<string | null>(null);
  const { weekStart, projects } = reading;
  const [reader, setReader] = useState(readerNow);
  useEffect(() => {
    if (reader) return;
    // Without it the words are plain words; keeping them asks for it again.
    loadReader().then(setReader, () => {});
  }, [reader]);
  const readWith = useCallback((by: Reader) => by.readThought(text, { weekStart, projects, todo, off }), [text, weekStart, projects, todo, off]);
  const thought = useMemo(() => (reader && text.trim() ? readWith(reader) : null), [reader, text, readWith]);
  const suggestions = useMemo(() => (!reader || closed === text ? [] : reader.suggest(text, caret, reading)), [reader, closed, text, caret, reading]);
  const active = Math.min(asked, suggestions.length - 1);

  const accept = (to: Suggestion) => {
    setText(to.text);
    setAsked(-1);
    setCaret(to.caret);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(to.caret, to.caret);
    });
  };
  return {
    parts: thought?.parts ?? NO_PARTS,
    suggestions,
    active,
    thought,
    read: async () => readWith(await loadReader()),
    Row: reader?.UnderstoodRow ?? null,
    leave(part) {
      setOff((was) => new Set([...was, part.key]));
      box.current?.focus();
    },
    accept,
    onKeyDown(event) {
      if (suggestions.length === 0 || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return false;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const step = event.key === "ArrowDown" ? 1 : -1;
        setAsked(active < 0 ? (step > 0 ? 0 : suggestions.length - 1) : (active + step + suggestions.length) % suggestions.length);
      } else if (event.key === "Tab" && !event.shiftKey) accept(suggestions[Math.max(0, active)]!);
      // Enter keeps the thought, as always, unless one was chosen with the arrows.
      else if (event.key === "Enter" && active >= 0) accept(suggestions[active]!);
      else if (event.key === "Escape") setClosed(text);
      else return false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    },
    moved() {
      setCaret(box.current?.selectionStart ?? 0);
      setAsked(-1);
    },
    reset: () => setOff(NONE),
  };
}
