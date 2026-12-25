// What is done to the highlights of a page kept from the web, wherever it is
// asked for: the page, its list, the popup, the Highlights view. A change
// shows at once in the open page and in the Highlights view and is saved
// after; one that could not be saved is put back as it was, with a notice.

import { isoDay } from "../../lib/dates";
import { textHighlightLink } from "../../lib/kasten-links";
import type { NewTextHighlight, TextHighlight, TextHighlightEdit } from "../../lib/vault/annotation-types";
import type { NoteFile, VaultClient } from "../../lib/vault/types";
import { useSources } from "../sources/store";
import { useWorkspace } from "../workspace/store";
import { nextSteps, redoNewest, remember, undoNewest, type UndoAction } from "../workspace/undo";
import { noteAt } from "../workspace/tree";
import { brief } from "./brief";

type Change = (list: TextHighlight[]) => TextHighlight[];

const pages = new Set<(note: string, change: Change) => void>();

/** An open page hears of changes to highlights; returns how to stop. */
export function onMarks(listen: (note: string, change: Change) => void): () => void {
  pages.add(listen);
  return () => void pages.delete(listen);
}

function show(note: string, change: Change): void {
  for (const listen of [...pages]) listen(note, change);
  useSources.setState((s) => (s.pages?.some((p) => p.path === note) ? { pages: s.pages.map((p) => (p.path === note ? { ...p, highlights: change(p.highlights) } : p)) } : s));
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const put = (mark: TextHighlight, instead = mark.id): Change => (list) => (list.some((h) => h.id === instead) ? list.map((h) => (h.id === instead ? mark : h)) : [...list, mark]);
const drop = (id: string): Change => (list) => list.filter((h) => h.id !== id);

function clientNow(): VaultClient {
  const { client } = useWorkspace.getState();
  if (!client) throw new Error("No vault is open");
  return client;
}

/** The undo steps that are a highlight's, so that Ctrl+Z in the page's text can tell them from its own. */
const own = new WeakSet<UndoAction["run"]>();

function step(action: UndoAction): UndoAction {
  own.add(action.run);
  if (action.again) own.add(action.again);
  return action;
}

/** Takes back (or does again) the last highlight, when that is what was done last. False when the key is the text's. */
export function undoMark(way: "undo" | "redo"): boolean {
  const next = nextSteps()[way];
  if (!next || !own.has(next.run)) return false;
  void (way === "undo" ? undoNewest() : redoNewest());
  return true;
}

let coming = 1;
/** Highlights on their way to the vault, by the id they show under until then. */
const waiting = new Map<string, Promise<TextHighlight | null>>();

/** The id the vault has for a highlight that may have been made just now. */
async function savedId(id: string): Promise<string> {
  const made = waiting.get(id);
  if (!made) return id;
  const saved = await made;
  if (!saved) throw new Error("The highlight was not kept");
  return saved.id;
}

async function takeAway(note: string, id: string): Promise<true> {
  await clientNow().removeTextHighlight(note, id);
  show(note, drop(id));
  return true;
}

async function putBack(note: string, mark: TextHighlight): Promise<true> {
  await clientNow().putBackTextHighlight(note, mark);
  show(note, put(mark));
  return true;
}

/** Whether the highlight is as it was left: one with a new comment or a card is not taken away by an undo of making it. */
async function asLeft(note: string, mark: TextHighlight): Promise<boolean> {
  const now = (await clientNow().textHighlights(note)).find((h) => h.id === mark.id);
  return now !== undefined && now.comment === mark.comment && (now.cardId ?? null) === (mark.cardId ?? null);
}

const missing = async (note: string, id: string) => !(await clientNow().textHighlights(note)).some((h) => h.id === id);

/** Highlights words. It shows at once; Ctrl+Z takes it back. False when it could not be kept (that is said). */
export async function addMark(note: string, highlight: NewTextHighlight): Promise<boolean> {
  const id = `new-${coming++}`;
  const saving = (async () => clientNow().addTextHighlight(note, highlight))();
  waiting.set(
    id,
    saving.catch(() => null),
  );
  show(note, put({ id, anchor: highlight.anchor, color: highlight.color, comment: highlight.comment ?? null, created: new Date().toISOString() }));
  try {
    const mark = await saving;
    // A read of the page meanwhile may have brought it already.
    show(note, (list) => (list.some((h) => h.id === mark.id) ? drop(id) : put(mark, id))(list));
    remember(`Highlighted “${brief(mark.anchor.quote, 40)}”`, step({ run: () => takeAway(note, mark.id), fits: () => asLeft(note, mark), again: () => putBack(note, mark), fitsAgain: () => missing(note, mark.id) }));
    return true;
  } catch (err) {
    show(note, drop(id));
    useWorkspace.getState().toast(`The highlight was not kept: ${message(err)}`, "failed");
    return false;
  } finally {
    waiting.delete(id);
  }
}

/** Changes a highlight's colour or comment. */
export async function editMark(note: string, id: string, edit: TextHighlightEdit): Promise<boolean> {
  let before: TextHighlight | undefined;
  show(note, (list) => {
    before = list.find((h) => h.id === id) ?? before;
    return list.map((h) => (h.id === id ? { ...h, ...(edit.color ? { color: edit.color } : {}), ...(edit.comment !== undefined ? { comment: edit.comment.trim() || null } : {}) } : h));
  });
  try {
    const saved = await clientNow().editTextHighlight(note, await savedId(id), edit);
    show(note, (list) => list.map((h) => (h.id === saved.id ? saved : h)));
    return true;
  } catch (err) {
    if (before) show(note, (list) => list.map((h) => (h.id === id ? before! : h)));
    useWorkspace.getState().toast(`The highlight was not changed: ${message(err)}`, "failed");
    return false;
  }
}

/** Takes a highlight away, with a notice that offers Undo. */
export async function removeMark(note: string, highlight: TextHighlight): Promise<boolean> {
  const { toast } = useWorkspace.getState();
  show(note, drop(highlight.id));
  try {
    const id = await savedId(highlight.id);
    // As the vault has it: what is shown may be a moment behind.
    const mark = (await clientNow().textHighlights(note)).find((h) => h.id === id) ?? { ...highlight, id };
    await clientNow().removeTextHighlight(note, id);
    show(note, drop(id));
    toast("Removed the highlight", { label: "Undo", ...step({ run: () => putBack(note, mark), fits: () => missing(note, id), again: () => takeAway(note, id), fitsAgain: () => asLeft(note, mark) }) });
    return true;
  } catch (err) {
    show(note, put(highlight));
    toast(`The highlight was not removed: ${message(err)}`, "failed");
    return false;
  }
}

/** The highlight's card, made on first asking. */
export async function markCard(note: string, id: string): Promise<NoteFile | null> {
  try {
    const saved = await savedId(id);
    const card = await clientNow().textHighlightCard(note, saved, isoDay(new Date()));
    useWorkspace.getState().noteChanged(card.meta);
    show(note, (list) => list.map((h) => (h.id === saved ? { ...h, cardId: card.meta.id, card: card.meta.path } : h)));
    return card;
  } catch (err) {
    useWorkspace.getState().toast(`The card was not made: ${message(err)}`, "failed");
    return null;
  }
}

/** Puts words on the clipboard and says so. */
export function copyWords(text: string, done: string): void {
  const { toast } = useWorkspace.getState();
  void (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
    () => toast(done),
    () => toast("It could not be copied", "failed"),
  );
}

/** Copies a link that opens the page at the highlight. */
export function copyMarkLink(note: string, id: string): void {
  const { notes, toast } = useWorkspace.getState();
  const page = noteAt(notes, note)?.id;
  if (!page) return toast("This page has no id to link to yet. Save it, then try again");
  void savedId(id).then(
    (saved) => copyWords(textHighlightLink(page, saved), "Copied the link to this highlight"),
    (err: unknown) => toast(message(err), "failed"),
  );
}
