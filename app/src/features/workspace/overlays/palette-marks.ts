// What a mark at the start of the palette's field asks for: `+` keeps the
// words after it, as a note or a to-do, and `>` lists commands alone.

import { useEffect, useMemo, useRef } from "react";

import { isoDay, nearDay } from "../../../lib/dates";
import { readThought, type Thought, type ThoughtOptions } from "../../../lib/read-thought";
import { useShell } from "../../../lib/store";
import { usePluginsVersion } from "../../../plugins/registry";
import { lineIcon } from "../../../ui/glyph";
import { editorKeys } from "../../shortcuts/editor-keys";
import { keyLabel, useKeys } from "../../shortcuts/store";
import { keepThought, readingNow } from "../keep-thought";
import { allCommands } from "./commands";
import { score } from "./match";
import { fitsHere } from "./needs";
import type { Row } from "./palette-rows";

/** The mark `query` starts with and the words after it; null for a search. */
export function markOf(query: string): { mark: "+" | ">"; words: string } | null {
  const [, mark, words] = /^\s*([+>])([\s\S]*)$/.exec(query) ?? [];
  return mark ? { mark: mark as "+" | ">", words: words!.trim() } : null;
}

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

function keepRows(words: string, options: ThoughtOptions, keep: (how: { todo?: boolean; open: boolean }) => void): Row[] {
  const today = isoDay(options.now ?? new Date());
  const read = readThought(words, options);
  const note = words ? understood(read, today) || "Note" : "Type a thought after the +";
  // A project it names is where it goes, a note as well as a to-do.
  const asTodo = readThought(words, { ...options, todo: true });
  const place = asTodo.project ? "" : "in today's journal";
  const todo = words ? [understood(asTodo, today), place].filter(Boolean).join(" · ") : "A day, a #tag or a >project in it is understood";
  // The palette stays until the words are safe, so that a failure leaves them in the field.
  return [
    { key: "keep:note", icon: lineIcon("inbox"), label: read.project ? `Keep in “${read.project.title}”` : "Keep in the Inbox", detail: note, stay: true, run: (how) => keep({ open: how === "tab" }) },
    { key: "keep:todo", icon: lineIcon("todo"), label: "Add a to-do", detail: todo, stay: true, run: (how) => keep({ todo: true, open: how === "tab" }) },
  ];
}

function commandRows(words: string): Row[] {
  const { keymap } = useKeys.getState();
  return allCommands()
    .filter(fitsHere)
    .map((c) => ({ c, s: Math.max(score(c.label, words), c.words ? score(c.words, words) / 2 : 0) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map(({ c }): Row => ({ key: `cmd:${c.id}`, icon: lineIcon("chevron"), label: c.label, hint: keyLabel(keymap, c.id) || undefined, run: () => c.run() }));
}

/** The palette's rows for a query that starts with a mark; null for a search. */
export function useMarkedRows(query: string): Row[] | null {
  const plugins = usePluginsVersion();
  const saving = useRef(false);
  /** What the field holds now; null once the palette is gone. */
  const field = useRef<string | null>(null);
  useEffect(() => {
    field.current = query;
    return () => {
      field.current = null;
    };
  }, [query]);
  return useMemo(() => {
    const asked = markOf(query);
    if (!asked) return null;
    if (asked.mark === ">") return commandRows(asked.words);
    const keep = async (how: { todo?: boolean; open: boolean }) => {
      // Enter held down keeps it once.
      if (!asked.words || saving.current) return;
      saving.current = true;
      try {
        const kept = await keepThought(asked.words, how);
        // Words typed since are not kept yet, and a palette opened since is another one.
        if (kept && field.current === query) useShell.getState().setPalette(false);
      } finally {
        saving.current = false;
      }
    };
    return keepRows(asked.words, readingNow(), (how) => void keep(how));
    // `plugins` stands for their commands, which are read from a registry.
  }, [query, plugins]);
}

/** What the keys do, along the foot of the palette. */
export function footOf(query: string): string[] {
  const mark = markOf(query)?.mark;
  if (mark === "+") return ["↑↓ to choose", "↵ to keep", editorKeys("Ctrl+↵ to keep and open"), "Esc to close"];
  if (mark === ">") return ["↑↓ to choose", "↵ to run", "Esc to close"];
  return ["↑↓ to choose", "↵ to open", editorKeys("Ctrl+↵ new tab · Shift+↵ side stack · Alt+↵ split"), "Esc to close"];
}
