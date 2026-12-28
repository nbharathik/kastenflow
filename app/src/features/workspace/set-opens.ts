// Setting "Always open in" of a page or a project: one key of one file, the pages
// inside left as they are. Those that say their own are named in a second
// notice, which offers to clear them; nothing is cleared unless that is asked.

import { BATCH_LIMITS, type BatchRun } from "../../lib/vault/batch-types";
import type { NoteMeta } from "../../lib/vault/types";
import type { UndoNotice } from "./notices";
import type { Opens } from "./opens";
import { ownChoicesInside, ownOpens } from "./opens-in";
import { flushPath, pageFor, reloadOpenPage } from "./page/open-page";
import { setLayout } from "./page/page-layout";
import { useWorkspace } from "./store";
import { noteAt } from "./tree";
import { still, undoCommitted, type Say } from "./undo";
import { undoMany } from "./undo-many";

const IN_WORDS: Record<Opens, string> = {
  here: "in full",
  tab: "in a new tab",
  right: "to the right",
  "peek-side": "in a side peek",
  "peek-center": "in a center peek",
  stack: "in the side stack",
};

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The note as the lists have it now. */
const live = (note: NoteMeta): NoteMeta => noteAt(useWorkspace.getState().notes, note.path) ?? note;

const saying = (note: NoteMeta, value: Opens | null) =>
  `${note.kind === "project" ? `Pages inside “${note.title}” open` : `“${note.title}” opens`} ${value ? IN_WORDS[value] : "the same as above"}`;

/** Writes the key. False when an open page could not save it: that page has said so, and tries again by itself. */
async function write(note: NoteMeta, value: Opens | null): Promise<boolean> {
  const { client, noteChanged } = useWorkspace.getState();
  const session = pageFor(note.path);
  if (session) {
    // Through the open page, so its next save builds on this one.
    setLayout(session, "opens", value);
    await session.flush();
    return !session.holds("opens");
  }
  if (!client) return false;
  // A page just closed may still be saving its last words.
  await flushPath(note.path);
  noteChanged((await client.setMeta(note.path, "opens", value)).meta);
  return true;
}

/** Reads the lists again after a change to several files, and the open pages among them. */
async function catchUp(paths: readonly string[]): Promise<void> {
  await useWorkspace.getState().refresh();
  for (const path of paths) reloadOpenPage(path);
}

/** Sets the key on all of `paths` as one commit. Null where the vault cannot do so (the browser preview, or history is off), and for more than one batch holds. */
async function together(paths: readonly string[], value: Opens | null, reason: string): Promise<BatchRun | null> {
  const { client } = useWorkspace.getState();
  if (!client || paths.length > BATCH_LIMITS.changes) return null;
  await flushPath(...paths);
  let run: BatchRun;
  try {
    run = await client.runBatch(paths.map((path) => ({ kind: "set_note_meta", path, key: "opens", value })), reason);
  } catch (err) {
    if (/needs the (vault's history|desktop app)/.test(message(err))) return null;
    throw err;
  }
  await catchUp(paths);
  return run;
}

/** Sets where `note` opens, or with null leaves it to what it is in. Says so with an Undo; false when it could not. An undo passes its own `say`. */
export async function setOpens(note: NoteMeta, value: Opens | null, say?: Say): Promise<boolean> {
  const tell: Say = say ?? useWorkspace.getState().toast;
  const was = live(note);
  const before = ownOpens(was);
  try {
    if (was.opens && before === null) {
      // A word nobody here knows cannot be written back through the key, so its Undo is the commit's.
      const run = await together([was.path], value, saying(was, value));
      if (!run && !(await write(was, value))) return false;
      tell(saying(was, value), run ? undoCommitted(run.commit, { said: "It says what it said before", then: () => catchUp([was.path]) }) : undefined);
    } else {
      if (!(await write(was, value))) return false;
      const now = live(was);
      tell(saying(now, value), { label: "Undo", run: (say) => setOpens(now, before, say), fits: () => still(now, (n) => n.opens) });
    }
  } catch (err) {
    tell(message(err), "failed");
    return false;
  }
  if (!say && value) offerInside(live(was), value);
  return true;
}

/** Says that pages inside open their own way, and offers to have them follow. */
function offerInside(note: NoteMeta, value: Opens): void {
  const { notes, toast } = useWorkspace.getState();
  const { length } = ownChoicesInside(notes, note);
  if (length === 0) return;
  toast(length === 1 ? "1 page inside opens its own way" : `${length} pages inside open their own way`, {
    label: length === 1 ? "Use it for that one too" : "Use it for them too",
    run: () => {
      // The choice may have been undone or changed while the notice was on show.
      if (ownOpens(live(note)) === value) return clearInside(note);
      toast("Nothing was changed: the choice is no longer the one this was about");
    },
  });
}

/** Has every page inside `note` follow it: clears their own choices, as one change with one Undo. */
export async function clearInside(note: NoteMeta): Promise<boolean> {
  const { toast } = useWorkspace.getState();
  const pages = ownChoicesInside(useWorkspace.getState().notes, live(note));
  if (pages.length === 0) return false;
  const paths = pages.map((page) => page.path);
  const count = (n: number) => `${n} ${n === 1 ? "page" : "pages"} inside`;
  try {
    const run = await together(paths, null, `Open ${count(pages.length)} “${note.title}” the same way`);
    if (run) {
      toast(`${count(pages.length)} now follow${pages.length === 1 ? "s" : ""} “${note.title}”`, undoCommitted(run.commit, { said: "They open their own way again", then: () => catchUp(paths) }));
      return true;
    }
    const cleared: NoteMeta[] = [];
    let why = "";
    for (const page of pages) {
      try {
        if (await write(page, null)) cleared.push(page);
        else why ||= "it could not be saved";
      } catch (err) {
        why ||= message(err);
      }
    }
    const left = pages.length - cleared.length;
    const text = left > 0 ? `${cleared.length} of ${count(pages.length)} now follow “${note.title}”: ${why}` : `${count(pages.length)} now follow${pages.length === 1 ? "s" : ""} “${note.title}”`;
    const action = cleared.length > 0 ? putBack(cleared) : undefined;
    toast(text, { failed: left > 0, action });
    return left === 0;
  } catch (err) {
    toast(message(err), "failed");
    return false;
  }
}

/** The Undo of pages cleared one by one: each gets its own choice back, unless it was given another since. */
const putBack = (cleared: readonly NoteMeta[]): UndoNotice => ({
  label: "Undo",
  run: undoMany(cleared, {
    name: (page) => page.title,
    back: async (page) => {
      const now = noteAt(useWorkspace.getState().notes, page.path);
      if (!now || now.opens) return false;
      if (!(await write(now, ownOpens(page)))) throw new Error("it could not be saved");
      return true;
    },
    did: "put back",
    gone: "had changed since",
  }),
});
