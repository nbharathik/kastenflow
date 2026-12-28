// Putting words back that an earlier run could not save. They go where they
// belong as typed on the version they were typed on: a change made since is
// merged, or they come beside it in a copy, and nothing is written over. Only
// once they are in the vault are they let go here.

import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import type { NewNote, NoteFile, VaultClient } from "../../../lib/vault/types";
import { land } from "../../diagrams/left-unsaved";
import { prettyXml } from "../../diagrams/pretty-xml";
import { localStamp } from "../../templates/template-vars";
import { isDraft } from "../drafts";
import { useWorkspace } from "../store";
import { fileOf, hideKeptWords, kindOf, nameOf, readKeptWords } from "./kept-words";
import { flushPath, takeIn } from "./open-page";
import { missing } from "./page-session";
import { forgetLeft, toRestore, type Left } from "./unsaved";

/** Makes a page of the words. Its project or the page above it may be gone since: then it goes in the library. */
async function intoNewPage(client: VaultClient, left: Left, title: string): Promise<string> {
  const { day, project } = left.draft ?? {};
  const plain: NewNote = { kind: "page", title, body: left.body, date: localStamp() };
  if (day) {
    // A journal day has one page: the words go into it, with what it says by now.
    const { wordsIntoDay } = await import("../../journal/day-draft");
    const { meta } = await wordsIntoDay(client, day, left.body, project).catch((err: unknown) => (project ? client.create(plain) : Promise.reject(err)));
    useWorkspace.getState().noteChanged(meta);
    return meta.path;
  }
  const as = left.draft && { ...left.draft, ...plain, kind: left.draft.kind };
  const made = await (as ? client.create(as).catch((err: unknown) => (as.project || as.parent ? client.create(plain) : Promise.reject(err))) : client.create(plain));
  useWorkspace.getState().noteChanged(made.meta);
  return made.meta.path;
}

/** Puts the words into their page. Null when it is not there any more, or another page has its place. */
async function intoPage(client: VaultClient, left: Left): Promise<string | null> {
  const { path } = left;
  // In place of the page they would take its headings, tables and links away.
  if (left.words) return null;
  const note: NoteFile | null = await client.read(path).catch((err: unknown) => (missing(err) ? null : Promise.reject(err)));
  if (!note) return null;
  const how = toRestore(left, note, splitFrontmatter(note.text).body);
  if (how === "leave") return null;
  if (how === "forget") return path;
  // What is typed in it now goes first.
  await flushPath(path);
  const saved = await client.saveBody(path, left.body, left.base);
  const { noteChanged, rename, toast } = useWorkspace.getState();
  noteChanged(saved.note.meta);
  takeIn(saved.note);
  if (saved.status === "conflict") {
    toast(`“${nameOf(left)}” changed since, so the words are in a copy of it`);
    return saved.copy;
  }
  if (left.retitled === undefined) return path;
  if (!(await rename(path, left.retitled))) throw new Error("its new title could not be saved");
  // The file goes by its title, so it may have another name now.
  const { id } = saved.note.meta;
  return useWorkspace.getState().notes.find((note) => id !== null && note.id === id)?.path ?? path;
}

/** Puts the words where they belong; answers what to open. What has an editor of its own takes them up as it opens, and lets them go itself. */
async function putBack(client: VaultClient, left: Left): Promise<string> {
  const { path } = fileOf(left);
  const kind = kindOf(left);
  if (isDraft(path)) return intoNewPage(client, left, left.retitled ?? left.title ?? left.draft?.title ?? "");
  if (kind === "text" || path.endsWith(".deck")) return path;
  if (kind === "drawing") return (await land(client, path, prettyXml(left.body), null, left.base)).path;
  const at =
    kind === "page"
      ? await intoPage(client, left)
      : await client.addSticky(path, left.body).then(
          () => path,
          (err: unknown) => (missing(err) ? null : Promise.reject(err)),
        );
  return at ?? intoNewPage(client, left, `${nameOf(left)} (recovered)`);
}

/** Puts the words back and opens where they are; when that cannot be done they stay in the list, and the person hears why. */
export async function openKept(left: Left): Promise<void> {
  const { client, openPath, toast } = useWorkspace.getState();
  if (!client) return;
  try {
    const path = await putBack(client, left);
    const taken = kindOf(left) !== "text" && !path.endsWith(".deck");
    if (taken) forgetLeft(left);
    hideKeptWords();
    readKeptWords();
    openPath(path);
    const { file } = fileOf(left);
    if (file !== undefined) toast(`Open “${file}” in this page’s code: the typing is back there`);
  } catch (err) {
    toast(`Could not put the words of “${nameOf(left)}” back: ${err instanceof Error ? err.message : String(err)}`, "failed");
  }
}
