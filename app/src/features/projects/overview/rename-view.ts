// A saved view under another name. Pages show a view by its name
// (`![[Trip#view:Board]]`), so those that name it are written again together
// with the project's page: one batch, which one Undo takes back whole.

import { BATCH_LIMITS, type BatchChange } from "../../../lib/vault/batch-types";
import type { NoteMeta, PageBlock, VaultClient } from "../../../lib/vault/types";
import { writeProps } from "../../calendar/write";
import { renamedInLink } from "../../pages/editor/project-view";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { directoryOf, linkParts, linkSpans, placeOf } from "../../workspace/links";
import { flushOpenPage, flushPath, reloadOpenPage } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { remember, undoCommitted } from "../../workspace/undo";
import { changeViews } from "../views/change-views";
import { projectPageOf, tableTab } from "./open";
import { readOverview, replaceTable, viewNamed, type Overview } from "./overview";
import { readPrefs } from "./overview-prefs";
import { KEY, showOverviewTab } from "./overview-tab";

/** Pages read at the same time. */
const AT_ONCE = 16;
/** Blocks whose text is not what stands in the page, or is not read as links. */
const NOT_TEXT: readonly PageBlock["kind"][] = ["code", "math", "html", "toggle", "columns", "column"];

/** `text` with each link that `swap` gives another inside, and how many those are. */
function relink(text: string, swap: (inner: string) => string | null): { text: string; count: number } {
  let out = "";
  let last = 0;
  let count = 0;
  for (const [start, end] of linkSpans(text)) {
    const now = swap(text.slice(start, end));
    if (now === null) continue;
    out += text.slice(last, start) + now;
    last = end;
    count++;
  }
  return { text: out + text.slice(last), count };
}

interface Found {
  /** The page with its links rewritten; null when none of them can be. */
  change: BatchChange | null;
  path: string;
  /** Links that stay as they are: in a block too long to be written again by itself. */
  left: number;
}

/** The change to the page `note` that makes it name the view `now`; null when it does not name it. */
async function inPage(client: VaultClient, notes: readonly NoteMeta[], project: NoteMeta, note: NoteMeta, was: string, now: string): Promise<Found | null> {
  const swap = (inner: string) => {
    const next = renamedInLink(inner, was, now);
    if (next === null) return null;
    const { target } = linkParts(inner);
    const to = target ? directoryOf(notes).resolve(target, placeOf(note)) : { note };
    return to && "note" in to && projectPageOf(notes, to.note)?.path === project.path ? next : null;
  };
  const all = relink(splitFrontmatter((await client.read(note.path)).text).body, swap).count;
  if (all === 0) return null;
  const { blocks } = await client.pageBlocks(note.path);
  let written = 0;
  const steps = blocks.flatMap((block) => {
    // The text of a long block is cut, with a mark at its end.
    if (NOT_TEXT.includes(block.kind) || [...block.text].length > 400) return [];
    const { text, count } = relink(block.text, swap);
    written += count;
    return count > 0 ? [{ op: "replace", block: { block: block.id, hash: block.hash }, markdown: text }] : [];
  });
  return { path: note.path, left: all - written, change: steps.length > 0 ? { kind: "edit_page", path: note.path, steps } : null };
}

/** The pages that may name a view of the project: its own, and those that link to its page. */
async function mayName(client: VaultClient, notes: readonly NoteMeta[], project: NoteMeta): Promise<NoteMeta[]> {
  const linking = new Set((await client.backlinks(project.path)).map((link) => link.path));
  return notes.filter((n) => n.kind !== "template" && (n.project === project.project || linking.has(n.path)));
}

const pagesOf = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

/** Shows the view under the name it has again, where it is on show. */
function follow(folder: string, from: string, to: string): void {
  try {
    if (readPrefs(JSON.parse(localStorage.getItem(KEY(folder)) ?? "null")).tab === tableTab(from)) showOverviewTab(folder, tableTab(to));
  } catch {
    // The overview shows its pages.
  }
}

/** Writes the project's views, `overview`, in which `was` is now called `now`, and every page that names it. An error when nothing was written. */
export async function writeRenamed(path: string, overview: string[] | null, was: string, now: string): Promise<void> {
  // What was typed may name the view.
  await flushOpenPage();
  const { client, notes, noteChanged, toast, refresh } = useWorkspace.getState();
  const project = noteAt(notes, path);
  if (!client || !project) throw new Error("The project's page is not there any more");
  const folder = project.project ?? "";
  const found: Found[] = [];
  if (client.kind === "vault") {
    const pages = await mayName(client, notes, project);
    for (let i = 0; i < pages.length; i += AT_ONCE) {
      const some = await Promise.all(pages.slice(i, i + AT_ONCE).map((page) => inPage(client, notes, project, page, was, now)));
      found.push(...some.flatMap((f) => f ?? []));
    }
  }
  const changes = found.flatMap((f) => f.change ?? []);
  const left = found.filter((f) => f.left > 0).length;
  const keep = (n: number, why: string) => `${pagesOf(n)} still ${n === 1 ? "names" : "name"} it “${was}”: ${why}`;

  const alone = async () => {
    noteChanged((await writeProps(client, path, { overview })).meta);
    remember(`Renamed the view “${was}”`, {
      run: async (say) => {
        const named = (views: Overview) => {
          const view = viewNamed(views, now);
          return view ? replaceTable(views, now, { ...view, name: was }) : views;
        };
        const back = await changeViews(path, named, say);
        if (back) follow(folder, now, was);
        return back;
      },
      fits: () => {
        const views = readOverview(noteAt(useWorkspace.getState().notes, path)?.props);
        return viewNamed(views, now) !== null && viewNamed(views, was) === null;
      },
    });
  };
  if (changes.length === 0) {
    await alone();
    if (left > 0) toast(keep(left, "the link stands in a long paragraph or a very long page"));
    return;
  }
  if (changes.length >= BATCH_LIMITS.changes) {
    await alone();
    return toast(keep(found.length, `one change holds ${BATCH_LIMITS.changes} pages at most`));
  }
  const paths = [...new Set([path, ...found.flatMap((f) => (f.change ? [f.path] : []))])];
  const catchUp = async () => {
    await refresh();
    for (const each of paths) reloadOpenPage(each);
  };
  await flushPath(...paths);
  let commit: string | null;
  try {
    ({ commit } = await client.runBatch([{ kind: "update_props", path, props: { overview } }, ...changes], `Rename the view “${was}” to “${now}”`));
  } catch (err) {
    // Without history there is no change of several pages; the view gets its name all the same.
    if (!(err instanceof Error ? err.message : String(err)).includes("needs the vault's history")) throw err;
    await alone();
    return toast(keep(found.length, "changing them too needs history, which is off in Settings"));
  }
  await catchUp();
  toast(
    `Renamed the view to “${now}”, in ${pagesOf(changes.length)} too${left > 0 ? `. ${keep(left, "the link stands in a long paragraph or a very long page")}` : ""}`,
    undoCommitted(commit, {
      then: async () => {
        await catchUp();
        follow(folder, now, was);
      },
    }),
  );
}
