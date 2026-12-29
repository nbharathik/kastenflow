// What the message box offers while something is typed after a "/", an "@" or
// "[[": where the typed word starts, and the rows that match it. The list
// itself is BoxMenu.tsx.

import { longDay } from "../../../lib/dates";
import { parseWhen } from "../../../lib/natural-date";
import type { NoteMeta } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { journalPath } from "../../journal/day-path";
import { iconOf, titleOf } from "../../workspace/names";
import { byModified, matchTitles } from "../../workspace/overlays/match";
import { boardChip, cardsChip, deckChip, noteChip } from "../context";
import type { ChatSkill } from "../skills";
import type { Chip } from "../thread";
import type { AiAction } from "../types";

/** What was typed to open the list, and since. */
export interface Trigger {
  kind: "do" | "add";
  /** Where the "/", "@" or "[[" is in the text. */
  at: number;
  query: string;
}

/** What choosing a row does: words put in place of what was typed, a chip added, or something of the chat's own. */
export interface Choice {
  text?: string;
  chip?: Chip;
  run?: "new" | "clear";
  /** An action with fields, which are asked for first; its words come after. */
  action?: AiAction;
}

export interface BoxItem {
  key: string;
  label: string;
  detail?: string;
  icon: string;
  choice: Choice;
}

export interface BoxGroup {
  label: string;
  items: BoxItem[];
}

/** Longer than this, it is a sentence and not a search. */
const MOST = 40;

/** The "/" at the start of a line, or the "@" or "[[" at the start of a word, that the caret is behind. */
export function triggerAt(text: string, caret: number): Trigger | null {
  const line = text.slice(text.lastIndexOf("\n", caret - 1) + 1, caret);
  const found = (kind: Trigger["kind"], query: string, length: number): Trigger | null => (query.length > MOST || /^\s/.test(query) ? null : { kind, at: caret - query.length - length, query });
  const slash = /^\s*\/([^/]*)$/.exec(line);
  if (slash) return found("do", slash[1]!, 1);
  const link = /\[\[([^[\]]*)$/.exec(line);
  if (link) return found("add", link[1]!, 2);
  const at = /(?:^|\s)@([^@]*)$/.exec(line);
  return at ? found("add", at[1]!, 1) : null;
}

const has = (label: string, query: string) => label.toLowerCase().includes(query.trim().toLowerCase());
const filled = (groups: BoxGroup[]) => groups.filter((g) => g.items.length > 0);

/** The rows of "/": the AI actions, the person's skills, and what the chat itself does. A space ends their words, so an "@" can follow at once. */
export function thingsToDo(query: string, actions: readonly AiAction[], skills: readonly ChatSkill[], canClear: boolean): BoxGroup[] {
  const chat: BoxItem[] = [
    { key: "chat:new", label: "New chat", icon: lineIcon("compose"), choice: { text: "", run: "new" } },
    ...(canClear ? [{ key: "chat:clear", label: "Clear context", detail: "Takes every chip off", icon: lineIcon("close"), choice: { text: "", run: "clear" as const } }] : []),
  ];
  return filled([
    { label: "What can be done", items: actions.filter((a) => has(a.title, query)).map((a) => ({ key: `action:${a.slug}`, label: a.title, icon: lineIcon("sparkle"), choice: a.fields?.length ? { action: a } : { text: `${a.instruction} ` } })) },
    {
      label: "Skills",
      items: skills
        .filter((s) => has(s.title, query))
        .map((s) => ({ key: `skill:${s.path}`, label: s.title, detail: s.hint || undefined, icon: lineIcon("wand"), choice: { text: `Use the skill “${s.title}”. `, chip: { kind: "note", label: s.title, ref: [s.path] } } })),
    },
    { label: "Chat", items: chat.filter((i) => has(i.label, query)) },
  ]);
}

export interface Around {
  notes: NoteMeta[];
  /** The page in front, and every page that is open. */
  page: NoteMeta | null;
  open: NoteMeta[];
  boards: readonly { path: string; title: string }[];
  decks: readonly { path: string; title: string }[];
}

const noteItem = (note: NoteMeta): BoxItem => ({ key: `note:${note.path}`, label: titleOf(note), icon: iconOf(note), choice: { text: "", chip: noteChip(note) } });

/** A day, as its words in the text and its journal page as a chip when there is one. */
function dayItem(query: string, notes: readonly NoteMeta[], now?: Date): BoxItem | null {
  const when = parseWhen(query, { now });
  if (!when?.dated) return null;
  const words = `${longDay(when.day)}${when.time ? `, ${when.time}` : ""}`;
  const path = journalPath(when.day);
  const page = notes.find((n) => n.path === path);
  return { key: `day:${when.day}`, label: words, detail: page ? "with its journal page" : undefined, icon: lineIcon("calendar"), choice: { text: `${words} `, chip: page && noteChip(page) } };
}

/** The rows of "@" and "[[": what is open, pages, whiteboards, presentations and days. */
export function thingsToAdd(query: string, { notes, page, open, boards, decks }: Around, now?: Date): BoxGroup[] {
  const typed = query.trim();
  const here: BoxItem[] = [
    ...(page ? [{ key: "here:page", label: "This page", detail: titleOf(page), icon: lineIcon("page"), choice: { text: "", chip: noteChip(page) } }] : []),
    ...(open.length > 1 ? [{ key: "here:open", label: "Open pages", detail: String(open.length), icon: lineIcon("cards"), choice: { text: "", chip: { ...cardsChip(open), label: `${open.length} open pages` } } }] : []),
  ].filter((i) => has(i.label, typed));
  // With a space it reads like a sentence, so only a title that holds all of it is meant.
  const found = !typed ? byModified(notes).slice(0, 6) : matchTitles(notes, typed, 6).filter((n) => !/\s/.test(typed) || has(titleOf(n), typed));
  const named = (list: Around["boards"]) => (typed ? list.filter((d) => has(d.title, typed)).slice(0, 3) : []);
  const day = dayItem(typed || "today", notes, now);
  const days = day ? [typed ? day : { ...day, label: `Today, ${day.label}` }] : [];
  return filled([
    ...(typed ? [{ label: "Dates", items: days }] : []),
    { label: "Open now", items: here },
    { label: "Pages", items: found.map(noteItem) },
    { label: "Whiteboards", items: named(boards).map((b) => ({ key: `board:${b.path}`, label: b.title, icon: lineIcon("board"), choice: { text: "", chip: boardChip(b) } })) },
    { label: "Presentations", items: named(decks).map((d) => ({ key: `deck:${d.path}`, label: d.title, icon: lineIcon("present"), choice: { text: "", chip: deckChip(d) } })) },
    ...(typed ? [] : [{ label: "Dates", items: days }]),
  ]);
}
