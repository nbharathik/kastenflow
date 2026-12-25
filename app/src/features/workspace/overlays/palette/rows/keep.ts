// `+` at the start of the box keeps the words after it, as a note or a to-do.

import { useCallback, useEffect, useRef } from "react";

import { isoDay, nearDay } from "../../../../../lib/dates";
import { readThought, type Thought, type ThoughtOptions } from "../../../../../lib/read-thought";
import { useShell } from "../../../../../lib/store";
import { lineIcon } from "../../../../../ui/glyph";
import { keepThought, readingNow } from "../../../keep-thought";
import type { PaletteRow } from "../types";

export type Keep = (words: string, how: { todo?: boolean; open: boolean }) => void;

/** What was understood, in a few words: "To-do · Tomorrow 14:00 · #work · Kiln". */
export function understood(thought: Thought, today: string): string {
  const words = thought.parts.map((part) => {
    switch (part.kind) {
      case "todo":
        return "To-do";
      case "when":
        return part.time ? `${nearDay(part.day, today)} ${part.time}` : nearDay(part.day, today);
      case "repeat":
        return part.rule;
      case "project":
        return part.title;
      case "tag":
        return `#${part.tag}`;
      case "link":
        return "Link";
    }
  });
  return words.join(" · ");
}

/** The two ways to keep `words`. */
export function keepRows(words: string, keep: Keep, options: ThoughtOptions = readingNow()): PaletteRow[] {
  const today = isoDay(options.now ?? new Date());
  const read = readThought(words, options);
  const note = words ? understood(read, today) || "Note" : "Type a thought after the +";
  // A project it names is where it goes, a note as well as a to-do.
  const asTodo = readThought(words, { ...options, todo: true });
  const place = asTodo.project ? "" : "in today's journal";
  const todo = words ? [understood(asTodo, today), place].filter(Boolean).join(" · ") : "A day, a #tag or a >project in it is understood";
  // The palette stays until the words are safe, so that a failure leaves them in the field.
  return [
    { key: "keep:note", icon: lineIcon("inbox"), label: read.project ? `Keep in “${read.project.title}”` : "Keep in the Inbox", detail: note, stay: true, run: (how) => keep(words, { open: how === "tab" }) },
    { key: "keep:todo", icon: lineIcon("todo"), label: "Add a to-do", detail: todo, stay: true, run: (how) => keep(words, { todo: true, open: how === "tab" }) },
  ];
}

/** Keeps the words and closes the box, which stays, with the words in it, when that fails. */
export function useKeep(query: string): Keep {
  const saving = useRef(false);
  /** What the field holds now; null once the box is gone. */
  const field = useRef<string | null>(null);
  useEffect(() => {
    field.current = query;
    return () => {
      field.current = null;
    };
  }, [query]);
  return useCallback((words, how) => {
    // Enter held down keeps it once.
    if (!words || saving.current) return;
    const asked = field.current;
    saving.current = true;
    void keepThought(words, how)
      // Words typed since are not kept yet, and a box opened since is another one.
      .then((kept) => kept && field.current === asked && useShell.getState().setPalette(false))
      .finally(() => (saving.current = false));
  }, []);
}
