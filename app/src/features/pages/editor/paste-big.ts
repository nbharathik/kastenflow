// A very large paste of plain text (a log, a whole file) goes in a piece at a
// time, with the window free between pieces, so that it never holds the page
// for long: typing, scrolling and the cursor keep answering while it lands.
// Each piece goes through the same paste path as a small one (the clipboard's
// Markdown reading), and the cut falls on a blank line outside a code fence so
// that no block is split.

import type { Ctx } from "@milkdown/kit/ctx";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

/** A paste longer than this many characters goes in pieces. */
export const BIG_PASTE_CHARS = 100_000;
/** The size a piece aims for. */
export const PIECE_CHARS = 20_000;

const FENCE = /^\s*(```|~~~)/;

/** `text` cut into pieces of about `size` characters, each ending at a blank
 * line that is not inside a code fence (or at a line's end after four times
 * `size` without one; a code fence is never cut). Joined again they are the text. */
export function piecesOf(text: string, size = PIECE_CHARS): string[] {
  const pieces: string[] = [];
  let start = 0;
  let fenced = false;
  let at = 0;
  while (at < text.length) {
    let end = text.indexOf("\n", at);
    end = end < 0 ? text.length : end + 1;
    const line = text.slice(at, end);
    if (FENCE.test(line)) fenced = !fenced;
    at = end;
    // A cut after an empty line once the piece is big enough, or at any line's end when no empty line came
    // (a log has none): a piece must not grow without end.
    if (!fenced && ((at - start >= size && line.trim() === "") || at - start >= size * 4)) {
      pieces.push(text.slice(start, at));
      start = at;
    }
  }
  if (start < text.length) pieces.push(text.slice(start));
  return pieces;
}

/** The window's next turn: whatever it has waiting (keys, scrolling, painting) runs first. */
const nextTurn = () => new Promise<void>((done) => setTimeout(done, 0));

/** Where the next piece goes, kept in step with the page by every change made while the window had its turn. */
interface Spot {
  pos: number | null;
}

const key = new PluginKey<Spot>("KASTEN_PASTE_BIG");

const busy = new WeakSet<EditorView>();
const listeners = new WeakMap<EditorView, Set<() => void>>();

/** Whether a big paste is still going into this page; the page's own save waits for its end. */
export const bigPasteBusy = (view: EditorView): boolean => busy.has(view);

/** Calls `fn` each time a big paste into `view` has ended (all in, or the page went away). Returns how to stop. */
export function onBigPasteSettled(view: EditorView, fn: () => void): () => void {
  const set = listeners.get(view) ?? new Set<() => void>();
  listeners.set(view, set);
  set.add(fn);
  return () => void set.delete(fn);
}

/** When the paste going in at this moment began, so that all its pieces undo as one; null between pieces. */
let now: { at: number; first: boolean } | null = null;
export const pasteTime = () => now;

/** Moves the caret to the paste's own place, if the person moved it, and pastes there. Returns the person's caret, mapped past the piece. */
function pasteAt(view: EditorView, piece: string, spot: number | null, began: number): { from: number; to: number } | null {
  let keep: { from: number; to: number } | null = null;
  if (spot !== null) {
    const { selection, doc } = view.state;
    const here = Math.min(spot, doc.content.size);
    if (selection.from !== here || selection.to !== here) {
      keep = { from: selection.from, to: selection.to };
      view.dispatch(view.state.tr.setSelection(TextSelection.near(doc.resolve(here))).setMeta("addToHistory", false));
    }
  }
  const sizeBefore = view.state.doc.content.size;
  const place = view.state.selection.from;
  now = { at: began, first: spot === null };
  try {
    view.pasteText(piece);
  } finally {
    now = null;
  }
  if (!keep) return null;
  const delta = view.state.doc.content.size - sizeBefore;
  const move = (p: number) => (p >= place ? p + delta : p);
  return { from: move(keep.from), to: move(keep.to) };
}

/** Pastes `text` into `view` a piece at a time; resolves when all is in or the page is gone.
 * Every piece goes where the paste began (followed through what is typed or clicked between pieces), and
 * the person's caret is put back after each piece, so a caret moved meanwhile never scatters the text. */
export async function pasteInPieces(view: EditorView, text: string, turn: () => Promise<void> = nextTurn): Promise<void> {
  const pieces = piecesOf(text);
  const began = Date.now();
  busy.add(view);
  try {
    for (let i = 0; i < pieces.length; i++) {
      if (view.isDestroyed) return;
      const caret = pasteAt(view, pieces[i]!, i === 0 ? null : (key.getState(view.state)?.pos ?? null), began);
      if (view.isDestroyed) return;
      // Remember the end of this piece as the place of the next; give the caret back to the person.
      let tr = view.state.tr.setMeta(key, { pos: view.state.selection.to }).setMeta("addToHistory", false);
      if (caret) {
        const size = tr.doc.content.size;
        tr = tr.setSelection(TextSelection.create(tr.doc, Math.min(caret.from, size), Math.min(caret.to, size)));
      }
      view.dispatch(tr);
      if (i < pieces.length - 1) await turn();
    }
  } finally {
    busy.delete(view);
    if (!view.isDestroyed) for (const fn of [...(listeners.get(view) ?? [])]) fn();
  }
}

export const pasteBig = $prose(
  (_ctx: Ctx) =>
    new Plugin<Spot>({
      key,
      state: {
        init: () => ({ pos: null }),
        apply(tr, spot) {
          const set = tr.getMeta(key) as Spot | undefined;
          if (set) return set;
          return tr.docChanged && spot.pos !== null ? { pos: tr.mapping.map(spot.pos, 1) } : spot;
        },
      },
      props: {
        handleDOMEvents: {
          paste(view, event) {
            if (!view.editable) return false;
            const data = event.clipboardData;
            // Only plain text: a paste with files or HTML has its own readers.
            if (!data || data.files.length > 0 || data.getData("text/html")) return false;
            const text = data.getData("text/plain");
            if (text.length <= BIG_PASTE_CHARS) return false;
            event.preventDefault();
            void pasteInPieces(view, text);
            return true;
          },
        },
      },
    }),
);
