// What the buttons of "May belong here" do. A link is written by the vault's
// append, after the page open on the file has saved what was typed, and that
// page takes the change in; its Undo takes out just that line again.

import type { NoteFile, NoteMeta } from "../../lib/vault/types";
import { hasHeading } from "../dashboard/todo-actions";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { linkFor, placeOf } from "../workspace/links";
import { titleOf } from "../workspace/names";
import { flushPath, takeIn, track } from "../workspace/page/open-page";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { NoLongerFits } from "../workspace/take-back";
import type { Say } from "../workspace/undo";
import { linkedIn, pairOf, withoutLine } from "./belongs";
import { useTurnedDown } from "./turned-down";

/** The heading the links stand under, made at the end of the page the first time. */
export const RELATED = "Related";
const HEADING = `## ${RELATED}`;

const toast: Say = (text, how) => useWorkspace.getState().toast(text, how);
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const bodyOf = (file: NoteFile) => splitFrontmatter(file.text).body;

function landed(file: NoteFile): void {
  useWorkspace.getState().noteChanged(file.meta);
  takeIn(file);
}

/** Where a page is now: it can have been moved since. */
const nowOf = (note: NoteMeta): NoteMeta => {
  const { notes } = useWorkspace.getState();
  return (note.id ? notes.find((one) => one.id === note.id) : undefined) ?? notes.find((one) => one.path === note.path) ?? note;
};

/** The last change asked for: two links are written one after the other, so that both find the heading. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const mine = track(last.then(change));
  // Whoever asked says why it failed; the next one goes on.
  last = mine.catch(() => null);
  return mine;
}

/** Writes a link to `to` under "Related" in `from`, with an Undo. False when it could not (the reason is said).
 * `onUndone` runs when it was taken back. */
export function linkHere(from: NoteMeta, to: NoteMeta, onUndone: () => void = () => {}, say: Say = toast): Promise<boolean> {
  return inTurn(async () => {
    const { client } = useWorkspace.getState();
    if (!client) return false;
    try {
      const [page, target] = [nowOf(from), nowOf(to)];
      await flushPath(page.path);
      const before = bodyOf(await client.read(page.path));
      const { notes } = useWorkspace.getState();
      // Written by hand a moment ago: one link is enough.
      if (linkedIn(before, notes, page).has(target.path)) return true;
      const line = `- ${linkFor(target, notes, placeOf(page))}`;
      const made = !hasHeading(before, RELATED);
      const saved = made ? await client.append(page.path, `${HEADING}\n\n${line}`, null) : await client.append(page.path, line, RELATED);
      landed(saved);
      say(`Linked “${titleOf(target)}” under ${RELATED}`, {
        label: "Undo",
        run: async () => {
          await unlink(page, { line, heading: made ? HEADING : null, before, after: bodyOf(saved) });
          onUndone();
          return true;
        },
        again: (say) => linkHere(from, to, onUndone, say),
      });
      return true;
    } catch (err) {
      say(message(err), "failed");
      return false;
    }
  });
}

interface Written {
  line: string;
  /** The heading that was made with it. */
  heading: string | null;
  before: string;
  after: string;
}

/** Takes the link out again; everything written in the page since stays. */
function unlink(page: NoteMeta, { line, heading, before, after }: Written): Promise<void> {
  return inTurn(async () => {
    const { client } = useWorkspace.getState();
    if (!client) throw new Error("No vault is open.");
    const { path } = nowOf(page);
    await flushPath(path);
    const now = await client.read(path);
    const body = bodyOf(now);
    const next = body === after ? before : withoutLine(body, line, heading);
    if (next === null) throw new NoLongerFits("Not undone: the link was changed or taken out since.");
    landed((await client.saveBody(path, next, now.hash)).note);
  });
}

/** Never offers these two to each other again, with an Undo. */
export function turnDown(page: NoteMeta, other: NoteMeta): void {
  const pair = pairOf(page, other);
  const { add, remove } = useTurnedDown.getState();
  add(pair);
  toast(`“${titleOf(other)}” will not be offered here again`, {
    label: "Undo",
    run: () => {
      remove(pair);
      return true;
    },
    again: () => {
      add(pair);
      return true;
    },
  });
}

/** Turns the line off for every page. */
export function turnOff(): void {
  const set = (comeBack: boolean) => {
    usePrefs.getState().set({ comeBack });
    return true;
  };
  set(false);
  toast("Turned off. Settings, Pages turns it on again", { label: "Undo", run: () => set(true), again: () => set(false) });
}
