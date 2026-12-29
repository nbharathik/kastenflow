// Takes a change that something else made to an open page into its editor,
// block by block, while the person goes on. What touches the block they are
// writing in waits: until they leave the block or stop for a while, or, when
// they go on writing there, for their word on it.

import type { NoteFile, VaultClient } from "../../lib/vault/types";
import { joined } from "../changes/text-changes";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import type { PageEditorHandle } from "../pages/editor/page-handle";
import type { Writer } from "../pages/editor/take-in-motion";
import { passTyping } from "../workspace/page/open-page";
import type { PageSession, Waiting } from "../workspace/page/page-session";
import { arrive } from "./arrive";
import { writerOf } from "./names";
import { useLive } from "./store";

/** Someone who has not typed for this long is not writing in the block any more. */
export const WRITING_MS = 5_000;
interface Live {
  editor: PageEditorHandle;
  /** Tells what else shows the text that it is another one now. */
  onText(body: string): void;
  /** Starts the page again on this text. */
  restart(body: string): void;
  /** When the person last typed. */
  typedAt: number;
  /** Ends the wait of a change that is held back. */
  stop: (() => void) | null;
}

const pages = new WeakMap<PageSession, Live>();

/** The editor of a page is there (or, with null, gone). */
export function setLiveEditor(session: PageSession, editor: PageEditorHandle | null, how?: Pick<Live, "onText" | "restart">): void {
  pages.get(session)?.stop?.();
  if (editor && how) pages.set(session, { ...how, editor, typedAt: 0, stop: null });
  else pages.delete(session);
}

/** The page shows another text by other means: what was held back is in it, or is over. */
export const goAlone = (session: PageSession): void => pages.get(session)?.stop?.();

/** The person typed in the page. */
export function typedIn(session: PageSession): void {
  const live = pages.get(session);
  if (live) live.typedAt = Date.now();
}

interface From {
  client: VaultClient;
  /** A change nobody has to be told of: made by the person elsewhere in the app. */
  quiet: boolean;
  /** Told what the page shows of this version, and again when it shows all of it. */
  shows(body: string): void;
}

/** Who wrote this version of the page: the agent whose change made it, else "outside". */
async function whoWrote(client: VaultClient, note: NoteFile): Promise<string> {
  const { path } = note.meta;
  const [last] = await client.history(path, 1).catch(() => []);
  if (!last?.agent) return "outside";
  // An agent may have written the version before this one.
  const text = await client.version(last.id, path).catch(() => null);
  return text === note.text ? last.author.replace(/^agent:/, "") : "outside";
}

/** Puts `body` in the page's editor. False when it cannot take it now. */
function put(live: Live, body: string, by: Promise<Writer | null>): boolean {
  if (!live.editor.takeIn(body, by)) return false;
  live.onText(body);
  return true;
}

/** Takes the version `note` of the file in. `base` is what the page's text was last the same as. False when the page has no editor
 * that can: then it is up to the page. */
export function takeArrived(session: PageSession, note: NoteFile, base: string, { client, quiet, shows }: From): boolean {
  const live = pages.get(session);
  if (!live) return false;
  const theirs = splitFrontmatter(note.text).body;
  const mine = session.text;
  const writing = Date.now() - live.typedAt < WRITING_MS && live.editor.focused() ? live.editor.caretBlock() : null;
  // With nothing typed, what the editor shows is what both started from, also while a change is held back.
  const { shown, whole, clash } = arrive({ base: session.typing ? base : mine, mine, theirs, writing });
  const who = quiet ? Promise.resolve(null) : whoWrote(client, note);
  const by = who.then((client) => (client && client !== "outside" ? writerOf(client) : null));
  if (shown !== mine && !put(live, shown, by)) return false;
  live.stop?.();
  const path = session.path;
  session.goOn(note, shown, shown === whole ? null : hold(session, live, whole, by, path, shows));
  shows(shown);
  if (clash !== null) suggest(path, whole, clash, who);
  if (quiet) return true;
  if (shown !== mine) useLive.getState().add(path, { before: mine, after: shown });
  void who.then((client) => {
    if (client !== null && client !== "outside") useLive.getState().by(path, client);
  });
  return true;
}

/** Holds back what touches the block being written in; `whole` is the page with it. */
function hold(session: PageSession, live: Live, whole: string, by: Promise<Writer | null>, path: string, shows: From["shows"]): Waiting {
  const release = () => {
    // The last keys first: they may be in that very block.
    passTyping(session);
    if (live.stop !== stop) return;
    const mine = session.text;
    stop();
    session.caughtUp(whole);
    if (put(live, whole, by)) shows(whole);
    else live.restart(whole);
    useLive.getState().add(path, { before: mine, after: whole });
  };
  const left = () => {
    const block = live.editor.focused() ? live.editor.caretBlock() : null;
    if (!block || block.from !== at?.from) release();
  };
  const at = live.editor.caretBlock();
  // Each key puts the end off.
  let timer: ReturnType<typeof setTimeout>;
  const rest = () => {
    const left = live.typedAt + WRITING_MS - Date.now();
    if (left <= 0) release();
    else timer = setTimeout(rest, left);
  };
  let frame = 0;
  // Looked at after the move is done, and once for many.
  const moved = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(left);
  };
  document.addEventListener("selectionchange", moved);
  const stop = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    document.removeEventListener("selectionchange", moved);
    if (live.stop === stop) live.stop = null;
  };
  live.stop = stop;
  rest();
  return {
    meet(before, typed) {
      stop();
      const both = joined(before, typed, whole);
      if (both.text !== typed) {
        if (!put(live, both.text, by)) live.restart(both.text);
        useLive.getState().add(path, { before: typed, after: both.text });
      }
      if (both.apart > 0) suggest(path, both.text, both.theirs, by.then(() => whoWaits(path)));
      return both.text;
    },
  };
}

const whoWaits = (path: string): string | null => useLive.getState().came[path]?.clients.at(-1) ?? null;

/** Their words for a block the person wrote in: offered in the page, not put there. */
function suggest(path: string, base: string, theirs: string, who: Promise<string | null>): void {
  void Promise.all([import("../suggestions/waiting"), who]).then(
    ([{ addWaiting }, client]) => addWaiting(path, { client: client ?? "outside", base, theirs }),
    // The version is in the page's history all the same.
    () => {},
  );
}

/** Puts a text of the page in place of what it shows, as the person's own change: it is saved like typing. False when it could not. */
export function putBack(session: PageSession, body: string): boolean {
  const live = pages.get(session);
  if (!live) return false;
  if (!put(live, body, Promise.resolve(null))) return false;
  session.editBody(body);
  return true;
}
