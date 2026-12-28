// The browser preview's part for journals: a project's day at
// `projects/<project>/journal/<year>/<date>.md` (an ordinary note of type
// `journal`), adding to a day, and the projects that wrote on a day. Inside
// the app the core does these (journal_path.rs, templated.rs, index).

import type { JournalOps, ProjectJournalRef } from "../../../lib/vault/journal-types";
import type { NoteFile } from "../../../lib/vault/types";
import { journalPath } from "../../journal/day-path";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { setFrontmatterKey } from "../../pages/page/page-meta";
import { isOldJournalTemplate } from "./journal-template";
import { MemoryReferences } from "./memory-references";
import { eolOf } from "./memory-notes";
import { slugify, stamps } from "./vault-text";

export class MemoryJournals extends MemoryReferences implements JournalOps {
  /** Journal days being made, by path. */
  private readonly makingDays = new Map<string, Promise<NoteFile>>();

  /** The folder of a project named by folder or title; refused when there is none. */
  private journalFolder(project: string): string {
    const folder = slugify(project);
    if (!folder || project.includes("/") || project.includes("..")) throw new Error(`Not a project folder: ${project}`);
    if (!this.data.files[`projects/${folder}/_project.md`]) throw new Error(`No project called ${project}`);
    return folder;
  }

  async journal(date: string, project?: string | null): Promise<NoteFile> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Not a day: ${date}`);
    const folder = project ? this.journalFolder(project) : null;
    const path = journalPath(date, folder);
    if (this.data.files[path]) return this.get(path);
    // Two openings at once make one day, as the core's write lock has it.
    const making = this.makingDays.get(path);
    if (making) return making;
    const made = this.create({ kind: "journal", title: date, date, project: folder, template: this.dayTemplate(folder) }).finally(() => this.makingDays.delete(path));
    this.makingDays.set(path, made);
    return made;
  }

  /** What a new day starts from: a project's own template for its days, else the one chosen in Settings, while the vault has them. */
  private dayTemplate(project: string | null): string | null {
    const { files, config } = this.data;
    if (project !== null && files["templates/project-journal.md"]) return "project-journal";
    const chosen = config?.journal_template?.trim() ?? "";
    if (chosen && files[this.templateFile(chosen)]) return chosen;
    // The old default template's two headings stay out, as in the core.
    const saved = files["templates/journal.md"];
    return saved && !isOldJournalTemplate(saved.text) ? "journal" : null;
  }

  async journalAppend(date: string, markdown: string, heading?: string | null, project?: string | null): Promise<NoteFile> {
    const day = await this.journal(date, project);
    const { prefix, body } = splitFrontmatter(day.text);
    const eol = eolOf(day.text);
    const lead = body === "" || body.endsWith("\n") ? body : body + eol;
    const title = heading?.trim();
    const piece = markdown.trim() + eol;
    const named = title ? body.split(/\r?\n/).some((line) => /^#{1,6}[ \t]+/.test(line) && line.replace(/^#{1,6}[ \t]+/, "").trim() === title) : true;
    const added = named ? lead + piece : `${lead}${lead ? eol : ""}## ${title}${eol}${piece}`;
    const next = setFrontmatterKey(prefix, "updated", stamps(this.now()).stamp, eol);
    return this.put(day.meta.path, next + added);
  }

  async projectJournalsOn(date: string): Promise<ProjectJournalRef[]> {
    const refs: ProjectJournalRef[] = [];
    for (const path of Object.keys(this.data.files)) {
      const m = /^projects\/([^/]+)\/journal\/\d{4}\/(\d{4}-\d{2}-\d{2})\.md$/.exec(path);
      if (!m || m[2] !== date) continue;
      refs.push({ project: m[1]!, projectTitle: this.projectTitle(m[1]!), path, date });
    }
    return refs.sort((a, b) => a.projectTitle.localeCompare(b.projectTitle));
  }

  private projectTitle(folder: string): string {
    return this.metaOf(`projects/${folder}/_project.md`).title;
  }
}
