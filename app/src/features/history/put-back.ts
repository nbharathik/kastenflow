// Writing something of an earlier version back: the whole page as it was, or
// one part of it. Both go through the vault as a new version, so what the page
// says now stays in the history, and both can be undone while the page is as
// they left it.

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { errorText, type PanelPage } from "../panel/page-edit";
import type { CommitInfo, NoteFile, VaultClient } from "../../lib/vault/types";
import { flushPath, pageView, passTyping, takeIn } from "../workspace/page/open-page";
import { reloadLists } from "../workspace/reload";
import { useWorkspace } from "../workspace/store";
import { NoLongerFits } from "../workspace/take-back";
import { undoCommitted, type UndoAction } from "../workspace/undo";
import { whenText } from "./entry-words";
import { saidName } from "./looking";
import { withPart } from "./part";

const toast: ReturnType<typeof useWorkspace.getState>["toast"] = (text, how) => useWorkspace.getState().toast(text, how);

/** Whether the page at `path` is exactly as `left`, with what waits in it saved first. */
async function asLeft(client: VaultClient, path: string, left: string): Promise<boolean> {
  await flushPath(path);
  // A page that was moved or put in the trash since is not there to be read: it is not as it was left.
  const now = await client.read(path).catch(() => null);
  return now?.hash === left;
}

/** The commit that a restore made, which its Undo takes back. Null without a history to take it back in. */
async function madeBy(client: VaultClient, path: string, restored: NoteFile): Promise<string | null> {
  const [newest] = await client.history(path, 1).catch(() => []);
  return newest?.summary.startsWith("restore:") && (await client.version(newest.id, path)) === restored.text ? newest.id : null;
}

/** Shows a page that the vault has other text for now, wherever it is open. */
async function showNow(client: VaultClient, path: string): Promise<void> {
  const note = await client.read(path);
  takeIn(note);
  useWorkspace.getState().noteChanged(note.meta);
}

/** Puts the page back to `version`, as a new version. Answers whether it is so. */
export async function restorePage(page: PanelPage, version: CommitInfo): Promise<boolean> {
  const { client, session, onReload } = page;
  const path = session.path;
  try {
    // Typing waiting to be saved goes first, so it stays in the history too: what was typed in the last moments is handed over, then written.
    passTyping(session);
    await session.flush();
    if (session.unsaved) throw new Error("What was typed last could not be saved, so the page was left as it is");
    const before = await client.read(path);
    const restored = await client.restoreVersion(path, version.id);
    const view = pageView(session);
    if (restored.hash === before.hash) {
      toast("The page already is as it was then");
      return true;
    }
    useWorkspace.getState().noteChanged(restored.meta);
    onReload(restored, view);
    saidName();
    const commit = await madeBy(client, path, restored);
    const undo = undoCommitted(commit, { said: "The page is as it was before you restored it", then: () => Promise.all([showNow(client, path), reloadLists()]) });
    const text = `Restored the page from ${whenText(version.time)}`;
    if (undo) toast(text, { ...undo, fits: () => asLeft(client, path, restored.hash) });
    else toast(text);
    return true;
  } catch (err) {
    toast(`Could not restore the page: ${errorText(err)}`, "failed");
    return false;
  }
}

/** Writes `body` as the page's text, on top of `now`. */
async function write(client: VaultClient, now: NoteFile, body: string): Promise<NoteFile> {
  const saved = await client.saveBody(now.meta.path, body, now.hash);
  if (saved.status === "conflict") throw new NoLongerFits("Not done: the page changed in the same moment");
  takeIn(saved.note);
  useWorkspace.getState().noteChanged(saved.note.meta);
  return saved.note;
}

/** Puts block number `at` of the text `then` back into the page as it is now. */
export async function putBackPart({ client, session }: PanelPage, then: string, at: number): Promise<void> {
  const path = session.path;
  try {
    passTyping(session);
    await session.flush();
    if (session.unsaved) throw new Error("what was typed last could not be saved");
    const now = await client.read(path);
    const body = splitFrontmatter(now.text).body;
    const next = withPart(body, then, at);
    if (next === null || next === body) return toast("This part is in the page now");
    const done = await write(client, now, next);
    const undo: UndoAction = {
      run: async () => {
        await write(client, await client.read(path), body);
        return true;
      },
      fits: () => asLeft(client, path, done.hash),
    };
    toast("Put the part back into the page", { label: "Undo", ...undo });
  } catch (err) {
    toast(`Could not put the part back: ${errorText(err)}`, "failed");
  }
}
