// Moving blocks of the page the editor shows to a page of their own, or to one
// the person chooses. As for a table that becomes a database (table-database.ts),
// the page file has one writer: what was typed is saved first, the core moves
// the lines in one commit, and the saved page is shown again. The editor starts
// afresh then, with no undo of its own from before, so Ctrl+Z in the text cannot
// bring the words back here while they stay in the other page too.

import type { MovedBlocks, MoveTo, NoteMeta, VaultClient } from "../../../lib/vault/types";
import type { LinkProvider, PickedBlocks } from "../../pages/editor/links";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { isDraft, nowAt } from "../drafts";
import { titleOf } from "../names";
import { choosePage } from "../overlays/page-choice";
import { useWorkspace } from "../store";
import { undoCommitted } from "../undo";
import { writeEverything } from "./before-exit";
import { passTyping, reloadOpenPage } from "./open-page";
import type { PageSession } from "./page-session";

/** The kinds of note blocks can go to: not a chat, a highlight or a template. */
const HOLD_BLOCKS = ["page", "card", "project", "journal"];

const blocksOf = (n: number) => `${n.toLocaleString()} ${n === 1 ? "block" : "blocks"}`;
const sentence = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Shows the pages at `paths` as their files are now, and has the lists take it in. */
export async function showAgain(paths: Iterable<string>, changed: readonly NoteMeta[] = []): Promise<void> {
  const { noteChanged, refresh } = useWorkspace.getState();
  // First, so that the link in the page finds the page it goes to.
  changed.forEach(noteChanged);
  for (const path of new Set(paths)) reloadOpenPage(path);
  await refresh();
}

/** Moves them, or answers the sentence saying why nothing was. */
async function moved(client: VaultClient, session: PageSession, blocks: PickedBlocks, to: MoveTo): Promise<{ path: string; done: MovedBlocks } | { error: string }> {
  // Everything typed is written first: the lines are counted in the saved page, and nothing else writes it meanwhile.
  passTyping(session);
  await writeEverything();
  if (session.unsaved) return { error: "The page could not be saved first, so nothing was moved. Try again in a moment." };
  const path = nowAt(session.path);
  if (isDraft(path)) return { error: "This page is not saved yet, so nothing was moved. Try again in a moment." };
  try {
    const saved = await client.read(path);
    const found = blocks.lines(splitFrontmatter(saved.text).body);
    if ("error" in found) return found;
    return { path, done: await client.moveBlocks(path, saved.hash, found.lines, to) };
  } catch (err) {
    return { error: `Nothing was moved: ${sentence(err)}` };
  }
}

async function move(client: VaultClient, session: PageSession, blocks: PickedBlocks, how: "new" | "choose"): Promise<void> {
  const what = blocksOf(blocks.count);
  const to: MoveTo | null =
    how === "new" ? { title: blocks.title } : await choosePage({ label: "Move to page", placeholder: `Move ${what} to a page…`, kinds: HOLD_BLOCKS, leave: [nowAt(session.path)], canCreate: true });
  if (!to) return;
  const result = await moved(client, session, blocks, to);
  const { toast } = useWorkspace.getState();
  if ("error" in result) return toast(result.error, "failed");
  const { path, done } = result;
  const pages = [path, done.page.path, ...done.relinked];
  await showAgain(pages, [done.note.meta, done.page]);
  const title = titleOf(done.page);
  toast(`Moved ${what} to “${title}”`, undoCommitted(done.commit, { said: `Moved ${what} back from “${title}”`, then: () => showAgain(pages) }));
}

/** The page's "Page" under Turn into, and "Move to page…". */
export function moveBlockLinks(client: VaultClient, session: PageSession): Pick<LinkProvider, "moveBlocks"> {
  return { moveBlocks: (blocks, how) => move(client, session, blocks, how) };
}
