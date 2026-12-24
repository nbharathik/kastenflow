// Typing a character with a text box selected (not open) opens it, and the character is the first thing in it, as in PowerPoint and
// Keynote. The box takes the key before the slide's one-letter shortcuts do, because a person who selected a box and types means to write.
// On a blank slide that was added just now, with nothing selected, the letter begins the slide's title.

import type { Element, ListKind, Text } from "@kasten-slides/wasm";

import { placeholderOf } from "../../theme/index.ts";
import { titleLayoutOf } from "../outline/write.ts";
import { titleElement } from "../outline/titles.ts";
import { isUntouched, markFresh } from "../quick-add/fresh.ts";
import type { EditorSession } from "../session/session.ts";
import { isEmptyPlaceholder } from "./empty.ts";
import { isReady } from "./ready.ts";

/** The keys of a key press that matter here (a `KeyboardEvent` has them all). */
export interface TypedKey {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
}

/** Whether the key is a character that would be typed: one visible character with no chord, and not Space (which holds the hand tool on the slide). */
export function isTyping(event: TypedKey): boolean {
  return !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1 && event.key !== " ";
}

type TextElement = Extract<Element, { type: "text" }>;

/** The words with `char` at their end, in the style of the last run. `list` is what an empty slot makes of the first words typed in it. */
function withCharacter(text: Text, char: string, list: ListKind | null = null): Text {
  const paragraphs = text.paragraphs.map((paragraph) => ({ ...paragraph, runs: [...paragraph.runs] }));
  const last = paragraphs[paragraphs.length - 1];
  if (!last) return { ...text, paragraphs: [{ runs: [{ t: char }], ...(list ? { list } : {}) }] };
  const run = last.runs[last.runs.length - 1];
  if (run && !run.field) last.runs[last.runs.length - 1] = { ...run, t: run.t + char };
  else last.runs.push({ t: char });
  // A paragraph that was moved in by hand is left as it is, as the text editor leaves it.
  if (list && last.list == null && last.marginLeft == null && last.indent == null) last.list = list;
  return { ...text, paragraphs };
}

/** Puts the letter in the box and opens it. What is typed after it joins the step of undo that wrote the letter. */
function openWith(session: EditorSession, element: TextElement, char: string, join: boolean): void {
  const { theme } = session.deck;
  const slot = isEmptyPlaceholder(element) ? placeholderOf(theme, session.slide.layout, element) : undefined;
  session.elements.setText(element.id, withCharacter(element.text, char, slot?.list ?? null), session.state.slideId, join);
  markFresh(session, element.id);
  session.startEditing(element.id);
}

/** Begins the title of a blank slide with a letter: the slide gets the layout of a title alone. One step of undo with what is typed after it. */
function startTitle(session: EditorSession, char: string): boolean {
  const layout = titleLayoutOf(session.deck);
  if (!layout || session.run(() => session.core.apply("set_layout", { slide: session.state.slideId, layout })) === undefined) return false;
  const title = titleElement(session.slide);
  if (title) openWith(session, title, char, true);
  return title !== undefined;
}

/**
 * Opens the one selected text box with `event.key` as its last character, or, with nothing selected on a blank slide just added, a title
 * with it. Answers whether it did; false leaves the key to whatever else wants it (a shape, a table, several things selected, a locked
 * box, a tool in hand).
 */
export function typeIntoSelection(session: EditorSession, event: TypedKey): boolean {
  const { selection, tool, editing, slideId } = session.state;
  if (!isTyping(event) || tool !== "select" || editing !== null) return false;
  if (selection.length === 0) return isReady(session) && startTitle(session, event.key);
  if (selection.length !== 1) return false;
  const element = session.scope.find((e) => e.id === selection[0]);
  if (element?.type !== "text" || element.locked) return false;
  openWith(session, element, event.key, isUntouched(session, element.id, slideId));
  return true;
}
