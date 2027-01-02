// Everything open in the window that keeps edits for a moment before they are
// in their file: pages (in tabs, split panes and the side stack), and what has
// an editor of its own (a deck, a whiteboard, a diagram, a file of code). So
// whatever else writes, moves, copies or hands on a file can have its waiting
// edits saved first, and a change on disk reaches each page showing it.

import type { PageSpot } from "../../../lib/scroll-back";
import type { NoteFile } from "../../../lib/vault/types";
import type { NewPagesView } from "../../pages/editor/pages-view/ops";
import type { PageHistory } from "../../pages/editor/page-history";
import { isDraft, madeOf, nowAt } from "../drafts";
import { NotSavedError, type NotSaved } from "./not-saved";
import type { PageSession } from "./page-session";
import { keepUnsaved, keepWords } from "./unsaved";

/** Where the reader was in a page, to come back to. */
export interface PageView extends PageSpot {
  /** Where the caret was put; null when nobody has clicked or written in the text. */
  caret: number | null;
  /** The heading the caret is under. */
  heading?: string | null;
  /** The words of the line the caret is in. */
  line?: string | null;
  /** The text gets the focus back with the caret, unless something else has it by then. */
  focused?: boolean;
}

interface OpenPage {
  session: PageSession;
  /** Reloads the page from disk. */
  reload(): void;
  /** Reloads it only if the file changed and no edits are waiting. */
  /** `said`: a change from outside is told in words. */
  check(said?: boolean): void;
  view: (() => PageView) | null;
  /** Hands the page's typing not yet passed on (the editor's last moments,
   * a title still being typed) to its session. */
  pass: (() => void) | null;
  /** The undo of its editor, while it has one. */
  history: PageHistory | null;
  /** Puts a view of pages in its text, while it has an editor. */
  insertView: ((request: NewPagesView) => boolean) | null;
  /** Shows a text in its editor by changing only what differs, while it has one that can. */
  show: ((body: string) => boolean) | null;
}

const open = new Set<OpenPage>();
/** Pages just closed whose last words are still on their way to the file. */
const leaving = new Set<PageSession>();

/** Registers an open page; returns how to forget it. */
export function registerPage(session: PageSession, reload: () => void, check: (said?: boolean) => void): () => void {
  const entry: OpenPage = { session, reload, check, view: null, pass: null, history: null, insertView: null, show: null };
  open.add(entry);
  return () => {
    if (open.delete(entry) && session.unsaved) leaving.add(session);
  };
}

const entryOf = (session: PageSession) => [...open].find((e) => e.session === session);

/** Whether `path` is one of `paths`, or in one that is a folder (it ends in "/"). A draft goes by the page it became. */
const among = (path: string, paths: readonly string[]) => paths.some((p) => nowAt(p) === nowAt(path) || (p.endsWith("/") && nowAt(path).startsWith(p)));

/** The open page's session showing `path`, if any. */
export function pageFor(path: string): PageSession | undefined {
  return [...open].find((e) => among(e.session.path, [path]))?.session;
}

/** Something else open in the window that keeps edits waiting, saved at the same moments as the pages. */
export interface OpenWriter {
  /** The file its edits go to, and what a person calls it, as they are now. */
  file(): NotSaved;
  /** Saves what waits, the last typing in it too. */
  flush(): Promise<void>;
  /** Whether something in it is not in the file. Asked after `flush`, so that a save that failed is known. */
  unsaved(): boolean;
  /** The words that are not in the file, to keep on this computer when the app goes without them: null when there are none (a card was
   * moved), empty when the editor has them back by itself the next time it opens the file. Left out where they are kept as they are typed. */
  words?(): string | null;
}

const writers = new Set<OpenWriter>();
/** Editors just closed whose last save is still on its way. */
const closing = new Set<OpenWriter>();

/** Registers an editor that keeps edits of its own; returns how to forget it. */
export function registerWriter(writer: OpenWriter): () => void {
  writers.add(writer);
  return () => {
    if (writers.delete(writer) && writer.unsaved()) closing.add(writer);
  };
}

/** Writes sent to the vault that it has not answered yet. */
const underWay = new Set<Promise<void>>();

/** Counts a write as under way until the vault answers it. */
export function track<T>(write: Promise<T>): Promise<T> {
  const settled = write.then(
    () => {},
    () => {},
  );
  underWay.add(settled);
  void settled.then(() => underWay.delete(settled));
  return write;
}

/** Whatever may hold edits for a file: an open page, one just closed, or an editor of its own. */
interface Holder {
  file(): NotSaved;
  pass(): void;
  flush(): Promise<void>;
  unsaved(): boolean;
  /** Whether asking again at once is no use: the save failed. */
  failed(): boolean;
}

const notOpen = (one: Holder): Holder => ({ ...one, file: () => ({ ...one.file(), closed: true }) });

const ofPage = (session: PageSession, pass: (() => void) | null): Holder => ({
  file: () => ({ path: session.path, title: session.called }),
  pass: () => pass?.(),
  flush: () => session.flush(),
  unsaved: () => session.unsaved,
  failed: () => session.failing,
});

const ofWriter = (writer: OpenWriter): Holder => ({
  file: () => writer.file(),
  pass: () => {},
  flush: () => writer.flush(),
  unsaved: () => writer.unsaved(),
  failed: () => writer.unsaved(),
});

function holders(paths: readonly string[] | null): Holder[] {
  for (const session of leaving) if (!session.unsaved) leaving.delete(session);
  for (const writer of closing) if (!writer.unsaved()) closing.delete(writer);
  const all = [
    ...[...open].map((e) => ofPage(e.session, e.pass)),
    ...[...writers].map(ofWriter),
    // Said of a file only when nothing has it open: these are last in the list, and the first of a file counts.
    ...[...leaving].map((session) => ofPage(session, null)).map(notOpen),
    ...[...closing].map(ofWriter).map(notOpen),
  ];
  return paths ? all.filter((one) => among(one.file().path, paths)) : all;
}

/** Each file once, however many panes show it. */
const filesOf = (these: readonly Holder[]): NotSaved[] => [...new Map(these.map((one) => [one.file().path, one.file()] as const).reverse()).values()].reverse();

/** Typing can go on while it is being saved: how often what came in meanwhile is saved too. */
const ROUNDS = 5;

/** Saves what waits for `paths` (or for every file), the last typing too, and waits for it; answers what could not be saved. */
async function save(paths: readonly string[] | null, which: (one: Holder) => boolean = () => true): Promise<NotSaved[]> {
  const asks = () => holders(paths).filter(which);
  for (let round = 0; round < ROUNDS; round++) {
    // A merge starts a page again as another session, so what is open is asked for each time.
    const all = asks();
    for (const one of all) one.pass();
    // An editor's own last typing is known only to itself, so each is asked once whatever it says.
    const asked = round === 0 ? all : all.filter((one) => one.unsaved());
    if (asked.length === 0) break;
    // A save that fails says so itself; what matters here is what is left after it.
    await Promise.all(asked.map((one) => one.flush().catch(() => {})));
    if (asks().every((one) => !one.unsaved() || one.failed())) break;
  }
  return filesOf(asks().filter((one) => one.unsaved()));
}

/**
 * Saves what waits in everything open on `paths`, the last moments of typing
 * too, and waits for it. Whatever is not that page's own editor calls it before
 * it changes, moves, copies or hands on the file. Throws a sentence naming the
 * file when it could not be saved, so that nothing is done without its words.
 */
export async function flushPath(...paths: string[]): Promise<void> {
  const left = await save(paths);
  if (left.length > 0) throw new NotSavedError(left);
}

/** Saves what waits in everything open, the last moments of typing too; answers the files that could not be saved. */
export const flushOpenPage = (): Promise<NotSaved[]> => save(null);

/**
 * Saves everything open, for a change that can reach any of it (links that
 * follow a rename, a batch, an undo). Throws when one of `needed`, the files (or
 * folders) the change is about, could not be saved; any other page keeps its
 * words, and joins them with the change when it can be saved again.
 */
export async function flushAllFor(...needed: string[]): Promise<void> {
  const left = (await save(null)).filter((file) => among(file.path, needed));
  if (left.length > 0) throw new NotSavedError(left);
}

/** Whether it is a page still to be made: its words have no file yet. */
const unmade = (one: Holder) => isDraft(one.file().path) && !madeOf(one.file().path);

/**
 * Saves everything open as `flushAllFor` does, but for the pages still to be
 * made. The first word of one makes room for it in the page it goes in, so a
 * change that makes the room would wait for what is waiting for it.
 */
export async function flushMadeFor(...needed: string[]): Promise<void> {
  const left = (await save(null, (one) => !unmade(one))).filter((file) => among(file.path, needed));
  if (left.length > 0) throw new NotSavedError(left);
}

/** What else has to be written before the app closes, but not each time the pages are: the chats. */
const lastWrites = new Set<() => Promise<void>>();

/** Registers a write made when the app is about to close or restart; returns how to forget it. */
export function registerLastWrite(write: () => Promise<void>): () => void {
  lastWrites.add(write);
  return () => void lastWrites.delete(write);
}

/** How often it is looked again for writes that came after those waited for: something that writes without end does not hold the app. */
const MOST_TURNS = 20;

/**
 * Saves everything open and whatever else waits, and waits for each write
 * already sent, such as a picture being saved: the app is about to close,
 * restart or open another vault. Answers the files that could not be saved; one
 * of them does not cut the others short.
 */
export async function flushBeforeLeaving(): Promise<NotSaved[]> {
  for (let round = 0; round < MOST_TURNS; round++) {
    await Promise.allSettled([flushOpenPage(), ...[...lastWrites].map((write) => write())]);
    await Promise.all([...underWay]);
    // What a field starts as it is left (a value, a tick) can start another write once the first is answered.
    await new Promise((turn) => setTimeout(turn, 0));
    if (underWay.size === 0) break;
  }
  return unsavedNow();
}

/** The files whose words `keepNotSaved` kept: they may have been saved since. */
const keptWords = new Set<string>();

/** Keeps on this computer the words that editors of their own could not save (unsaved.ts). A page does so as it is typed in. */
export function keepNotSaved(): void {
  for (const path of keptWords) keepUnsaved(path, null);
  keptWords.clear();
  for (const writer of [...writers, ...closing]) {
    const body = writer.unsaved() ? (writer.words?.() ?? null) : null;
    if (body === null) continue;
    const { path, title } = writer.file();
    keepWords(path, { body, base: "", id: null, title, words: true, at: Date.now() });
    keptWords.add(path);
  }
}

/** Whether an editor that is open (but for the page of `mine`) has edits for `path` that are not in the file: they are that editor's
 * to save, not left behind. */
export const heldOpen = (path: string, mine: PageSession | null = null): boolean =>
  [...open].some((e) => e.session !== mine && among(e.session.path, [path]) && e.session.unsaved) ||
  [...writers].some((writer) => among(writer.file().path, [path]) && writer.unsaved());

/** The files something open has edits for that are not in them now. */
export const unsavedNow = (): NotSaved[] => filesOf(holders(null).filter((one) => one.unsaved()));

/** The pages of `path` that are open, or were just closed with something that is not in the file. */
export const sessionsOn = (path: string): PageSession[] => [...[...open].map((e) => e.session), ...leaving].filter((session) => among(session.path, [path]));

/** The page of `path` that was closed with something its file did not take, if any. */
export const leftOn = (path: string): PageSession | undefined => [...leaving].find((session) => session.unsaved && among(session.path, [path]));

/** Registers how to hand a page's latest typing to its session. */
export function setPagePass(session: PageSession, pass: (() => void) | null): void {
  const entry = entryOf(session);
  if (entry) entry.pass = pass;
}

/** Hands the latest typing of the page for `session` to it, before the
 * session writes, closes or reloads. */
export function passTyping(session: PageSession | null): void {
  if (session) entryOf(session)?.pass?.();
}

/** Has every page open on a file take in a change just made to it from elsewhere, so that its next save builds on it. A page whose
 * text changed is read again. */
export function takeIn(note: NoteFile): void {
  for (const entry of [...open]) {
    if (among(entry.session.path, [note.meta.path]) && !entry.session.adopt(note)) entry.reload();
  }
}

/** Has the other panes open on a page show what one of them (`by`, null for something else in the window) saved, and build on it: to them
 * it is no change from outside the app. */
export function shareSaved(by: PageSession | null, note: NoteFile): void {
  for (const { session, reload } of [...open]) {
    if (session !== by && session.currentHash !== note.hash && among(session.path, [note.meta.path]) && !session.adopt(note)) reload();
  }
}

/** Tells the open pages that the app moved or renamed files, by where each was: what is typed next goes to where it is now. */
export function pagesMoved(moves: ReadonlyMap<string, string>): void {
  for (const session of [...[...open].map((e) => e.session), ...leaving]) {
    const to = moves.get(nowAt(session.path));
    if (to !== undefined && to !== session.path) session.moved(to);
  }
}

/** Reloads the pages showing `path` (after an op changed that file, such as
 * links renamed), or every open page. */
export function reloadOpenPage(path?: string): void {
  for (const entry of [...open]) if (path === undefined || among(entry.session.path, [path])) entry.reload();
}

/** Tells the open pages that files changed on disk. */
export function filesChanged(paths: string[], said = true): void {
  for (const entry of [...open]) if (paths.includes(entry.session.path)) entry.check(said);
}

/** Asks every open page to look at its file (after a sleep, when changes may have gone unreported). */
export function checkOpenPages(): void {
  for (const entry of [...open]) entry.check();
}

/** Registers how to read a page's caret and scroll position. */
export function setPageView(session: PageSession, read: (() => PageView) | null): void {
  const entry = entryOf(session);
  if (entry) entry.view = read;
}

/** The page whose text has the focus, wherever it is shown (a tab, a peek, a card), and its caret. */
export function typedPage(): { path: string; caret: number | null } | null {
  for (const { session, view } of open) {
    const now = view?.();
    if (now?.focused) return { path: nowAt(session.path), caret: now.caret };
  }
  return null;
}

/** Registers the undo of a page's editor. */
export function setPageHistory(session: PageSession, history: PageHistory | null): void {
  const entry = entryOf(session);
  if (entry) entry.history = history;
}

/** Registers how a view of pages is put in the text of the page for `session` (null when its editor goes). */
export function setPageInsert(session: PageSession, insertView: OpenPage["insertView"]): void {
  const entry = entryOf(session);
  if (entry) entry.insertView = insertView;
}

/** What puts a view of pages in the page open on `path`; null when none is. */
export const pageInsert = (path: string): OpenPage["insertView"] => [...open].find((e) => e.insertView !== null && among(e.session.path, [path]))?.insertView ?? null;
/** Registers how a page's editor shows a text by changing only what differs. */
export function setPageShow(session: PageSession, show: ((body: string) => boolean) | null): void {
  const entry = entryOf(session);
  if (entry) entry.show = show;
}

/** Shows `body` in the running editor of the page for `session`; false when it has none that can. */
export const showInPage = (session: PageSession, body: string): boolean => entryOf(session)?.show?.(body) ?? false;

/** The undo of the page open on `path`, if it has one. */
export const pageHistory = (path: string): PageHistory | null => [...open].find((e) => e.history !== null && among(e.session.path, [path]))?.history ?? null;

/** Where the reader is in the page for `session`. */
export function pageView(session: PageSession): PageView | null {
  return entryOf(session)?.view?.() ?? null;
}
