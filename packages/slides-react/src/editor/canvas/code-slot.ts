// The slot of a layout for code holds a block of code. It is written in place, like any other slot; when it is left, the words typed into
// the empty slot become a code block there, with its colours and its language, in the same step of undo. Words that were in the slot
// already (a deck made before, or by an assistant) are left as they are until the person changes them to a block.

import type { Element, Text } from "@kasten-slides/wasm";
import { useEffect, useRef } from "react";

import { LINE_BREAK } from "../../text/index.ts";
import { isUntouched } from "../quick-add/fresh.ts";
import type { EditorSession } from "../session/session.ts";
import { isEmptyPlaceholder } from "./empty.ts";
import { isCodeText } from "./slot-keys.ts";

/** The language of the last code block of the deck, so a talk about one language says it once; Python, as for a new code block, when it has none. */
export function usualLanguage(session: EditorSession): string {
  const blocks = session.deck.slides.flatMap((slide) => slide.elements).filter((element): element is Extract<Element, { type: "code" }> => element.type === "code");
  return blocks.at(-1)?.language || "python";
}

/** The lines of a text as they were typed. */
const linesOf = (text: Text): string => text.paragraphs.map((paragraph) => paragraph.runs.map((run) => run.t).join("").replaceAll(LINE_BREAK, "\n")).join("\n");

/** Puts a code block where the words of the slot `id` are, in the step of undo that wrote them. */
export function toCodeBlock(session: EditorSession, slide: string, id: string): void {
  const elements = session.deck.slides.find((s) => s.id === slide)?.elements ?? [];
  const at = elements.findIndex((element) => element.id === id);
  const words = elements[at];
  if (words?.type !== "text" || isEmptyPlaceholder(words)) return;
  const { text, type: _type, id: _id, ...place } = words;
  const block = { ...place, type: "code", id: "", code: linesOf(text), language: usualLanguage(session), theme: "dark" } as Element;
  const chosen = session.state.slideId === slide && session.state.selection.length === 1 && session.state.selection[0] === id;
  const join = session.state.undoLabel === "set_rich_text";
  const made = session.run(() => {
    const removal = { slide, ids: [id] };
    if (join) session.core.applyIntoLast("delete_elements", removal);
    else session.core.apply("delete_elements", removal);
    return session.core.applyIntoLast("add_elements", { slide, elements: [block], at });
  });
  if (made && chosen) session.select(made.output.ids);
}

/** Watches the box that is open: a slot for code that was empty when it was opened becomes a code block when it is left. */
export function useCodeSlot(session: EditorSession, editing: string | null): void {
  const open = useRef<{ slide: string; id: string } | null>(null);
  useEffect(() => {
    const was = open.current;
    open.current = null;
    if (was && was.id !== editing) toCodeBlock(session, was.slide, was.id);
    const element = editing === null ? undefined : session.slide.elements.find((e) => e.id === editing);
    const slide = session.state.slideId;
    // A letter typed on the selected slot is in the box before it opens.
    if (element && isCodeText(session, element) && (isEmptyPlaceholder(element) || isUntouched(session, element.id, slide))) open.current = { slide, id: element.id };
  }, [session, editing]);
}
