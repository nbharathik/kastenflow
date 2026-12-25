// One page in one of the window's editors, from the moment it is opened until
// it is left. Everything here is of that page alone: the view its editor made
// for it, the text it was opened with, who hears of its changes. When the page
// is left its view is destroyed and the editor goes back to the others, so
// nothing typed in one page can ever be written to another.

import type { Node } from "@milkdown/kit/prose/model";
import type { Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { mark } from "../../../lib/trace";
import type { AgentMark } from "../../../lib/vault/types";
import { setAgentMarks } from "./blocks/agent-marks";
import { settleCaptions } from "./blocks/picture-fields";
import { openIn, type KastenCrepeOptions } from "./crepe";
import { leaveView } from "./leaving";
import { handleFor, type PageEditorHandle } from "./page-handle";
import { bigPasteBusy } from "./paste-big";
import { giveBack, type PooledEditor } from "./pool";
import { presentingAt, stopPresenting } from "./sections/api";
import { openNote, type OpenNote } from "./session";
import { showTaken } from "./take-in-motion";

export interface HeldPage {
  /** Whether it shows `body`: the text it was opened with, or what was typed since. */
  shows(body: string): boolean;
  readonly view: EditorView;
  readonly handle: PageEditorHandle;
  /** Hands the latest typing on now. */
  flush(): void;
  setMarks(marks: readonly AgentMark[] | undefined): void;
  /** Its tab is put away: hands on what was typed, and ends a talk it is giving. */
  rest(): void;
  /** Hands on what was typed, remembers what can be undone in the page `key`, and gives the editor back. */
  leave(key: string | undefined): void;
}

export interface PageCalls {
  onChange(body: string): void;
  /** A large paste begins to go in (true), or all of it was handed on (false). */
  onArriving(arriving: boolean): void;
  onSaveFailed(words: string, message: string): void;
  openFind(query: string): void;
  pageKey: string | undefined;
  options: Omit<KastenCrepeOptions, "onUpdate" | "onArriving">;
}

/** Opens `body` in `editor`, whose host is in the page already. */
export function holdPage(editor: PooledEditor, body: string, calls: PageCalls): HeldPage {
  let left = false;
  /** The document last handed on, and its text. Opening a page is not a change: as loaded it is the one the page already has, so it is not
   * written back (a pass over the whole page). */
  let sent: Node | null = null;
  let text = body;
  let note: OpenNote | undefined;
  const send = (doc: Node) => {
    if (left || !note || doc === sent) return;
    try {
      text = note.save();
    } catch (err) {
      // A page the editor cannot turn into Markdown must not throw out of the editor, nor look saved: the page is told, with the
      // words as plain text for a crash copy. `sent` stays, so the next change is tried again.
      const words = doc.textBetween(0, doc.content.size, "\n\n", " ");
      return calls.onSaveFailed(words, `This page could not be turned into text to save${err instanceof Error && err.message ? ` (${err.message})` : ""}`);
    }
    sent = doc;
    calls.onChange(text);
  };

  /** Whether a large paste is on its way in. */
  let incoming = false;
  const arriving = (now: boolean) => {
    if (left || incoming === now) return;
    incoming = now;
    calls.onArriving(now);
  };

  mark("open:editor");
  const view = openIn(editor.crepe, { ...calls.options, onUpdate: (_ctx, doc) => send(doc), onArriving: arriving });
  const opened = (note = openNote(editor.crepe, body, { key: calls.pageKey }));
  sent = view.state.doc;
  mark("open:parsed");

  const flush = () => {
    // What is still to come of a large paste is written with it.
    if (left) return;
    settleCaptions(view);
    send(view.state.doc);
  };
  const show = (now: string, give?: (tr: Transaction) => void) => {
    if (left || bigPasteBusy(view)) return false;
    opened.show(now, give);
    // It is what the page's file says, not a change made here.
    sent = view.state.doc;
    text = now;
    return true;
  };
  let marked = false;
  return {
    shows: (wanted) => wanted === body || wanted === text,
    view,
    handle: handleFor(view, {
      ctx: editor.crepe.editor.ctx,
      flush,
      show: (now) => show(now),
      takeIn: (now, by) => show(now, (tr) => showTaken(view, tr, by)),
      words: opened.words,
      caretBlock: opened.caretBlock,
      blocksAt: opened.blocksAt,
      openFind: calls.openFind,
    }),
    flush,
    setMarks(marks = []) {
      // Most pages have none, and then which line each block came from is never asked for.
      if (left || (marks.length === 0 && !marked)) return;
      // With the blocks of the text they were made for: the page may show a later one by now.
      setAgentMarks(view, { blocks: opened.blocks, marks });
      marked = true;
    },
    rest() {
      flush();
      if (!left && presentingAt(view.state) !== null) stopPresenting(view);
    },
    leave(key) {
      if (left) return;
      flush();
      // What could not be turned into text is not what the page would be opened with, and of a large paste a part is in the text alone.
      if (sent === view.state.doc && !bigPasteBusy(view)) opened.leave(key, text);
      arriving(false);
      left = true;
      leaveView(view);
      giveBack(editor);
    },
  };
}
