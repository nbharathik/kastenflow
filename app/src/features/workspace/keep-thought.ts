// Keeping a thought from any field of the window: a note in the Inbox or a
// project, a to-do on a project's page or today's journal, words added to a
// page. Said in a notice, and one step for Ctrl+Z.

import { nameOf, wordsFor, type Captured } from "../../capture/save";
import { aimOf, INBOX, placeName, type Target } from "../../capture/targets";
import { isAddress } from "../../lib/address";
import { readThought, type Thought } from "../../lib/read-thought";
import { putTodos } from "../dashboard/todo-actions";
import { flushPath, takeIn } from "./page/open-page";
import { titleOf } from "./names";
import { readingNow } from "./reading";
import { useWorkspace } from "./store";
import { remember, untouched } from "./undo";
import { clipOrKeep } from "./views/clip";

export { readingNow } from "./reading";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const inPlace = (place: string) => (place === "Inbox" ? "in the Inbox" : place === "Today's journal" ? "in today's journal" : `in “${place}”`);

export interface KeepHow {
  /** Where it is aimed; a project it names comes first. */
  target?: Target;
  /** Opens it, to go on writing. */
  open?: boolean;
}

/** Keeps what was understood. Null when it was refused, with a notice saying why. */
export async function keepRead(thought: Thought, { target = INBOX, open = false }: KeepHow = {}): Promise<Captured | null> {
  const { client, toast, openPath, noteChanged, notes, ensureJournal } = useWorkspace.getState();
  if (!client || !thought.markdown.trim()) return null;
  const aim = aimOf(target, thought);
  const place = placeName(aim);
  const name = nameOf(thought);
  const done = (path: string, title: string): Captured => {
    if (open) openPath(path);
    else toast(`Kept “${title}” ${inPlace(place)}`, { label: "Open", run: () => openPath(path) });
    return { path, title, place };
  };
  if (aim.kind === "inbox" && client.kind === "vault" && isAddress(thought.markdown)) {
    const clipped = await clipOrKeep(thought.markdown);
    // A PDF went to the PDFs, and is open already.
    if (clipped && !("meta" in clipped)) return { path: clipped.path, title: clipped.path.slice(clipped.path.lastIndexOf("/") + 1), place: "your PDFs" };
    if (clipped && open) openPath(clipped.meta.path);
    return clipped && { path: clipped.meta.path, title: clipped.meta.title, place };
  }
  const page = aim.kind === "page" ? aim.path : aim.kind === "journal" ? await ensureJournal() : aim.kind === "project" && thought.todo ? (notes.find((n) => n.kind === "project" && n.project === aim.slug)?.path ?? null) : null;
  if (aim.kind === "journal" && page === null) return null;
  if (page !== null && thought.todo) {
    const note = await putTodos(page, thought.markdown, `Added “${name}”`);
    return note && done(note.meta.path, name);
  }
  try {
    if (page !== null) {
      await flushPath(page);
      const note = await client.append(page, await wordsFor(thought));
      noteChanged(note.meta);
      takeIn(note);
      return done(note.meta.path, name);
    }
    const made = await client.capture(thought.markdown, thought.tags, aim.kind === "project" ? aim.slug : null);
    noteChanged(made.meta);
    let bin: string | null = null;
    remember(`Kept “${titleOf(made.meta)}”`, {
      // Into the trash and back: words written in it since stay where they are.
      fits: () => untouched(made),
      run: async (say) => {
        bin = await useWorkspace.getState().trash(made.meta.path, true, say);
        return bin;
      },
      again: (say) => (bin === null ? false : useWorkspace.getState().restore(bin, say)),
    });
    return done(made.meta.path, titleOf(made.meta));
  } catch (err) {
    toast(message(err), "failed");
    return null;
  }
}

export interface KeepOptions {
  /** A to-do, whatever it says: on the page of the project it names, else in today's journal. */
  todo?: boolean;
  open?: boolean;
  /** The project it is for, by its folder. */
  project?: string | null;
  off?: ReadonlySet<string>;
}

/** Reads what was typed and keeps it. Null when it was refused, with a notice saying why. */
export function keepThought(text: string, { todo = false, open = false, project = null, off }: KeepOptions = {}): Promise<Captured | null> {
  const reading = readingNow();
  const known = project === null ? undefined : reading.projects.find((p) => p.slug === project);
  const target: Target = known ? { kind: "project", ...known } : todo ? { kind: "journal" } : INBOX;
  return keepRead(readThought(text, { ...reading, todo, off }), { target, open });
}
