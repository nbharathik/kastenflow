// Putting an answer from the chat into a page, as the person's own edit: one
// change, which one Ctrl+Z takes back. An answer takes the place of a passage
// only where the passage still reads as it did when it was asked about, so
// words written since are never lost.

import { closeHistory } from "@milkdown/kit/prose/history";

import { say } from "../../../lib/say";
import { startInterval } from "../../../lib/use-interval";
import { isShown } from "../../../shell/visible-dom";
import type { AiRange } from "../../pages/editor/ai/ai";
import { cleanAnswer, placeAnswer, type Placing } from "../../pages/editor/ai/place";
import { editorsOf, onLiveEditors, type LiveEditor } from "../../pages/editor/ai/live";
import { settles, track, trackedIn } from "../../pages/editor/ai/tracked";
import { findWords, tight, wordsIn } from "../../pages/editor/ai/words";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { alsoReads, pageOf, type Asked } from "./asked";

/** How long an opened page may take to be there. */
const OPENS_MS = 8000;

const shownEditor = (page: string): LiveEditor | undefined => {
  const open = editorsOf(page).filter(({ view, loaded }) => loaded() && isShown(view.dom));
  return open.find(({ view }) => view.dom.closest(".kasten-pane.is-focused")) ?? open[0];
};

/** Brings the page to the front, in the tab it has or a new one. */
function bringForward(path: string): void {
  const ws = useWorkspace.getState();
  const { panes, focus } = ws.layout;
  const tabs = panes.flatMap((pane) => pane.tabs.filter((tab) => tab.place.path === path && tab.place.view === "page").map((tab) => ({ pane, tab })));
  const found = tabs.find(({ pane, tab }) => pane.active === tab.id) ?? tabs.find(({ pane }) => pane.id === focus) ?? tabs[0];
  if (found) ws.selectTab(found.pane.id, found.tab.id);
  else ws.openPath(path, "tab");
}

/** The page's editor, on show; the page is opened when it is not. Null when it does not come. */
async function editorFor(path: string, page: string): Promise<LiveEditor | null> {
  const there = shownEditor(page);
  if (there) return there;
  bringForward(path);
  return new Promise((resolve) => {
    const done = (found: LiveEditor | null) => {
      rest();
      clearTimeout(late);
      stop();
      resolve(found);
    };
    // A tab that was hidden is shown without an editor being made, so it is looked for as well as heard of.
    const look = () => {
      const found = shownEditor(page);
      if (found) done(found);
    };
    const stop = onLiveEditors(() => queueMicrotask(look));
    const rest = startInterval(look, 50);
    const late = setTimeout(() => done(null), OPENS_MS);
  });
}

/** Where the passage stands in this editor, or why that cannot be said. */
export function whereIs(editor: LiveEditor, asked: Asked): AiRange | "missing" | "twice" {
  const { state } = editor.view;
  for (const range of trackedIn(state, asked.id)) {
    const now = tight(state.doc, range);
    if (now && asked.letters.includes(wordsIn(state.doc, now.from, now.to).text)) return now;
  }
  const found = asked.letters.map((letters) => findWords(state.doc, letters));
  return found.find((one): one is AiRange => typeof one === "object") ?? (found.includes("twice") ? "twice" : "missing");
}

/** Puts `markdown` in the page; false when the page cannot hold it. */
function write(editor: LiveEditor, markdown: string, range: AiRange, how: Placing, asked?: Asked): boolean {
  const { view } = editor;
  const doc = editor.parse(cleanAnswer(markdown));
  if (!view.editable || !doc || doc.childCount === 0) return false;
  // Not one step with what was typed a moment ago.
  view.dispatch(closeHistory(view.state.tr));
  const tr = placeAnswer(view.state, doc.content, range, how);
  if (asked && how === "replace") {
    const placed = tight(tr.doc, { from: tr.mapping.map(range.from, -1), to: tr.mapping.map(range.to, 1) });
    if (placed) {
      alsoReads(asked, wordsIn(tr.doc, placed.from, placed.to).text);
      settles(tr, asked.id, placed);
    }
  }
  view.dispatch(tr);
  view.dispatch(closeHistory(view.state.tr));
  view.focus();
  return true;
}

/** The end of the block the person was last in; the end of the page when they were in none. */
function atCursor({ view, visited }: LiveEditor): AiRange {
  const at = visited() ? view.state.selection.to : view.state.doc.content.size;
  return { from: at, to: at };
}

const toast = (...args: Parameters<ReturnType<typeof useWorkspace.getState>["toast"]>) => useWorkspace.getState().toast(...args);

/** Puts an answer where its passage is ("replace"), or after it ("below"). Whether it went into the page. */
export async function placeAsked(asked: Asked, markdown: string, how: Placing): Promise<boolean> {
  const at = pageOf(asked);
  if (!at) {
    toast("The page this was asked about is gone. Copy the answer to keep it", "failed");
    return false;
  }
  const editor = await editorFor(at.path, at.page);
  if (!editor) {
    toast("The page did not open, so nothing was changed", "failed");
    return false;
  }
  const { view } = editor;
  if (asked.caret) {
    // The page may have been closed since: then where the cursor is now.
    const [spot] = trackedIn(view.state, asked.id);
    return finished(write(editor, markdown, spot ? { from: spot.to, to: spot.to } : atCursor(editor), "below"), "Inserted");
  }
  const where = whereIs(editor, asked);
  if (typeof where === "string") {
    if (how === "replace") {
      const why = where === "twice" ? "These words are in the page more than once, so nothing was replaced" : "The text was changed since, so nothing was replaced";
      toast(why, { failed: true, action: { label: "Insert below", run: () => void placeAsked(asked, markdown, "below") } });
      return false;
    }
    // Changed but still followed: below what it became.
    const [, outer] = trackedIn(view.state, asked.id);
    return finished(write(editor, markdown, outer ? { from: outer.to, to: outer.to } : atCursor(editor), "below"), "Inserted");
  }
  // From now on it is followed here, also when it was found by its words.
  if (how === "below") track(view, asked.id, where);
  return finished(write(editor, markdown, how === "below" ? { from: where.to, to: where.to } : where, how, asked), how === "replace" ? "Replaced" : "Inserted below");
}

function finished(went: boolean, words: string): boolean {
  if (went) say(words);
  else toast("This answer could not be put in the page", "failed");
  return went;
}

/** The editor of the page in front, when it can be written in. */
export function writableEditor(path: string | null): LiveEditor | null {
  const note = path ? noteAt(useWorkspace.getState().notes, path) : undefined;
  const editor = note && shownEditor(note.id ?? note.path);
  return editor?.view.editable ? editor : null;
}

/** Puts any answer after the block with the cursor in the page in front. */
export function insertInPage(path: string, markdown: string): boolean {
  const editor = writableEditor(path);
  const note = noteAt(useWorkspace.getState().notes, path);
  return Boolean(editor) && finished(write(editor!, markdown, atCursor(editor!), "below"), note ? `Inserted in “${titleOf(note)}”` : "Inserted");
}
