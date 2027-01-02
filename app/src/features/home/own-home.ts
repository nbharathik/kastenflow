// Home as a page of the person's own: makes that page out of what Home shows,
// puts another page in Home's place, and goes back to the usual Home. The page
// says itself that it is Home, in its properties, and is found by that
// (features/workspace/home-page.ts). Nothing is lost on the way: a page that
// is Home no longer stays as it is, and each step can be undone.

import type { NoteFile, NoteMeta } from "../../lib/vault/types";
import { writeProps } from "../calendar/write";
import { localStamp } from "../templates/template-vars";
import { homePage, saysHome } from "../workspace/home-page";
import { HOME } from "../workspace/layout";
import { titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { still, untouched, type Say } from "../workspace/undo";
import { homeText } from "./parts";

const workspace = () => useWorkspace.getState();
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The page that is Home; where there is none it is made, with what Home shows now in the same columns. Null when it could not be. */
export async function ownHome(): Promise<{ page: NoteMeta; made: NoteFile | null } | null> {
  const { client, notes, noteChanged, toast } = workspace();
  const there = homePage(notes);
  if (there) return { page: there, made: null };
  if (!client) return null;
  try {
    // A page about the house may be called Home already, and a link by that name leads to it.
    const title = notes.some((note) => note.title.trim().toLowerCase() === "home") ? "My Home" : "Home";
    const made = await client.create({ kind: "page", title, date: localStamp(), body: homeText(usePrefs.getState().homeSections), props: { home: true } });
    // As wide as Home is, before the page shows for the first time.
    const file = await client.setMeta(made.meta.path, "width", "full").catch(() => made);
    noteChanged(file.meta);
    return { page: file.meta, made: file };
  } catch (err) {
    toast(`Home could not be made a page: ${message(err)}`, "failed");
    return null;
  }
}

/** Says that Home is a page now, with the way back. */
export function saidOwnHome(made: NoteFile): void {
  workspace().toast("Home is a page you can edit now. Press “/” in it for Home's parts, tables, smart blocks and more", {
    label: "Undo",
    run: (say) => workspace().trash(made.meta.path, false, say),
    fits: () => untouched(made),
  });
}

/** "Edit Home as a page": made the first time, and shown. */
export async function editHome(): Promise<void> {
  const home = await ownHome();
  if (!home) return;
  workspace().go(HOME);
  if (home.made) saidOwnHome(home.made);
}

/** Puts `page` in the place of Home, or the usual Home with null. Whether it worked. */
export async function putHome(page: NoteMeta | null, say: Say = workspace().toast): Promise<boolean> {
  const { client, notes, noteChanged } = workspace();
  if (!client) return false;
  const was = homePage(notes);
  const mark = async (note: NoteMeta, home: true | null) => {
    const saved = await writeProps(client, note.path, { home });
    noteChanged(saved.meta);
    return saved.meta;
  };
  try {
    const now = page && (await mark(page, true));
    // All the others that say so, also one that another computer made meanwhile.
    for (const note of notes) if (saysHome(note) && note.path !== page?.path) await mark(note, null);
    const text = now ? `“${titleOf(now)}” is your Home now` : was ? `This is the usual Home again. “${titleOf(was)}” stays, as a page like any other` : "This is the usual Home";
    say(text, { label: "Undo", run: (say) => putHome(was, say), fits: () => (now ? still(now, saysHome) : homePage(workspace().notes) === null) });
    return true;
  } catch (err) {
    say(message(err), "failed");
    return false;
  }
}

/** "Back to the usual Home": the tabs that show the page go there too. */
export async function usualHome(): Promise<void> {
  const page = homePage(workspace().notes);
  if (!page || !(await putHome(null))) return;
  const { layout, settlePlace } = workspace();
  for (const { id, place } of layout.panes.flatMap((pane) => pane.tabs)) if (place.view === "page" && place.path === page.path) settlePlace(id, HOME);
}
