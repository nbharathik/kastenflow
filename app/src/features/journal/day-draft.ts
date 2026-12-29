// A journal day that has no file yet, as a page to write in. It shows what
// its page will start with (the journal's template, as the core fills it), and
// the first input makes the page through the core's own journal call, so its
// path, id and frontmatter are the ones every other way to a day gives it.
// Loaded with the first such day, not with the window.

import type { NewNote, NoteFile, VaultClient } from "../../lib/vault/types";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { fillTemplate } from "../templates/template-vars";
import { mergeWords } from "../workspace/page/merge-words";
import { isOldJournalTemplate } from "../workspace/preview/journal-template";
import { slugify } from "../workspace/preview/vault-text";

const bodyOf = (text: string) => splitFrontmatter(text).body;

/** The text a new page for `day` starts with: empty without a template. The days of a `project` have one of their own, when the vault has it. */
export async function dayText(client: VaultClient, day: string, project?: string | null): Promise<string> {
  const read = (name: string) => client.read(`templates/${name}.md`).then((note) => note.text, () => null);
  const theirs = project ? await read("project-journal") : null;
  if (theirs !== null) return fillTemplate(theirs, day, day, project!);
  const chosen = (await client.getConfig().catch(() => null))?.journal_template?.trim();
  const own = chosen ? await read(slugify(chosen)) : null;
  const usual = own ?? (await read("journal"));
  if (usual === null || (own === null && isOldJournalTemplate(usual))) return "";
  return fillTemplate(usual, day, day, project ?? "");
}

/** What is typed (on `shown`) and what the page says by now, both kept. */
export function joinDay(shown: string, typed: string, now: string): string {
  if (now === shown || now === typed || now.trim() === "") return typed;
  return mergeWords(shown, typed, now) ?? `${now.replace(/\n*$/, "\n\n")}${typed}`;
}

/** Writes what was typed on the day as it was shown into its page. */
export async function saveDay(client: VaultClient, path: string, shown: string, typed: string): Promise<NoteFile> {
  const now = await client.read(path);
  const body = joinDay(shown, typed, bodyOf(now.text));
  return body === bodyOf(now.text) ? now : (await client.saveBody(path, body, now.hash)).note;
}

/** Makes the page of `day` with what its first input brings. `shown` is the body it was shown with, `of` the project whose journal it is in. */
export async function makeDay(client: VaultClient, day: string, shown: string, { body, icon, project, parent, kind, template, date }: Partial<NewNote>, of?: string | null): Promise<NoteFile> {
  let note = await client.journal(day, of);
  if (body !== undefined && body !== null) note = await saveDay(client, note.meta.path, shown, body);
  if (icon) note = await client.setMeta(note.meta.path, "icon", icon);
  if (template) note = await client.applyTemplate(note.meta.path, template, date ?? day);
  if (project) note = await client.move(note.meta.path, project);
  if (parent) note = await client.nest(note.meta.path, parent);
  if (kind === "card" || kind === "page") note = await client.convert(note.meta.path, kind);
  return note;
}

/** Puts words kept from an earlier run into the page of `day`; answers its path. */
export async function wordsIntoDay(client: VaultClient, day: string, words: string, project?: string | null): Promise<NoteFile> {
  return makeDay(client, day, bodyOf(await dayText(client, day, project)), { body: words }, project);
}
