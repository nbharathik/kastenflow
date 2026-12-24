// The vault as lists a person walks through: projects with their pages, the
// library, the inbox, the journal by day, tags, and other folders.

import { addDays, dayOf, daysBetween } from "./dates";
import type { NoteTask } from "./extract";
import { byName, type FileInfo } from "./files";
import { changedAt, isArchived, journalDay, type NoteInfo } from "./note";

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
export const byTitle: (a: NoteInfo, b: NoteInfo) => number = byName;
const newest = (a: NoteInfo, b: NoteInfo): number => changedAt(b) - changedAt(a) || (a.path < b.path ? 1 : -1);

/** The folders that have a place of their own; notes in any other are listed by folder. */
const OWN = new Set(["inbox", "journal", "projects", "library", "sources", "chats", "templates", "tags", "assets"]);

export interface Folder {
  path: string;
  name: string;
  folders: Folder[];
  notes: NoteInfo[];
  files: FileInfo[];
  /** Notes and files in it and below it. */
  count: number;
}

export interface TaskRow {
  /** Unique among rows. */
  key: string;
  path: string;
  /** The note it stands in. */
  title: string;
  text: string;
  done: boolean;
  due?: string;
  at?: string;
  /** The line of the note's body, for a to-do inside one. */
  line?: number;
}

export interface TaskGroup {
  name: string;
  late: boolean;
  tasks: TaskRow[];
}

export class Vault {
  readonly projects: NoteInfo[] = [];
  readonly archived: NoteInfo[] = [];
  readonly library: NoteInfo[];
  /** Slides, whiteboards, diagrams, LaTeX documents and papers in the library. */
  readonly libraryFiles: FileInfo[] = [];
  /** Those that lie with the sources and attachments. */
  readonly files: FileInfo[] = [];
  readonly inbox: NoteInfo[] = [];
  readonly chats: NoteInfo[] = [];
  /** Journal pages, the newest day first. */
  readonly journal: NoteInfo[] = [];
  /** Lines captured for a day on a phone, by day, the oldest first. */
  readonly lines = new Map<string, NoteInfo[]>();
  readonly folders: Folder[];
  readonly tags: { tag: string; count: number }[];
  /** Every note of a project that is not archived, and every note outside projects. */
  readonly shown: NoteInfo[] = [];
  private readonly children = new Map<string, NoteInfo[]>();
  private readonly inProject = new Map<string, NoteInfo[]>();
  private readonly hidden = new Set<string>();
  private readonly byId = new Map<string, NoteInfo>();
  private readonly byPath = new Map<string, NoteInfo>();

  constructor(
    readonly notes: readonly NoteInfo[],
    private readonly allFiles: readonly FileInfo[] = [],
  ) {
    for (const note of notes) {
      this.byPath.set(note.path, note);
      if (note.id && !this.byId.has(note.id)) this.byId.set(note.id, note);
      if (note.kind !== "project") continue;
      if (isArchived(note)) this.hidden.add(note.project);
      (isArchived(note) ? this.archived : this.projects).push(note);
    }
    const loose: NoteInfo[] = [];
    const elsewhere: NoteInfo[] = [];
    const counts = new Map<string, number>();
    for (const note of notes) {
      const { path, project } = note;
      const parent = note.parent ? this.byId.get(note.parent) : undefined;
      const held = parent !== undefined && parent !== note && (parent.kind === "page" || parent.kind === "project") && !this.circles(note);
      if (held) push(this.children, parent.id, note);
      if (!held && project && note.kind !== "project" && note.kind !== "journal") push(this.inProject, project, note);
      if (this.isArchived(note)) continue;
      this.shown.push(note);
      for (const tag of new Set(note.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
      if (note.journal) push(this.lines, note.journal, note);
      else if (note.kind === "journal" && !project) this.journal.push(note);
      else if (note.kind === "chat") this.chats.push(note);
      else if (path.startsWith("inbox/")) this.inbox.push(note);
      else if (!held && !project) (path.includes("/") && !OWN.has(path.split("/")[0]!) ? elsewhere : loose).push(note);
    }
    for (const [id, list] of this.children) this.children.set(id, arranged(this.byId.get(id)?.order ?? [], list.sort(byTitle)));
    for (const list of this.inProject.values()) list.sort((a, b) => Number(a.kind === "card") - Number(b.kind === "card") || byTitle(a, b));
    for (const list of this.lines.values()) list.sort((a, b) => (a.created < b.created ? -1 : 1));
    this.projects.sort(byTitle);
    this.archived.sort(byTitle);
    this.inbox.sort(newest);
    this.chats.sort(newest);
    this.journal.sort((a, b) => (a.path < b.path ? 1 : -1));
    this.library = loose.filter((note) => note.kind !== "journal").sort(byTitle);
    const others: FileInfo[] = [];
    for (const file of [...allFiles].sort(byName)) {
      const top = file.folder.split("/")[0]!;
      if (file.project) continue;
      (top === "library" ? this.libraryFiles : !top || OWN.has(top) ? this.files : others).push(file);
    }
    this.folders = folderTree(elsewhere, others);
    this.tags = [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || collator.compare(a.tag, b.tag));
  }

  at(path: string): NoteInfo | undefined {
    return this.byPath.get(path);
  }

  /** Whether `note` lies above itself: two pages can each name the other as the page they lie under, and must still be listed. */
  private circles(note: NoteInfo): boolean {
    const seen = new Set<NoteInfo>();
    for (let up = this.byId.get(note.parent); up; up = this.byId.get(up.parent)) {
      if (up === note) return true;
      if (seen.has(up)) return false;
      seen.add(up);
    }
    return false;
  }

  isArchived(note: NoteInfo): boolean {
    return note.project !== "" && this.hidden.has(note.project);
  }

  isArchivedFile(file: FileInfo): boolean {
    return file.project !== "" && this.hidden.has(file.project);
  }

  /** A project's slides, whiteboards, diagrams, LaTeX documents and papers. */
  projectFiles(project: string): FileInfo[] {
    return this.allFiles.filter((file) => file.project === project).sort(byName);
  }

  file(path: string): FileInfo | undefined {
    return this.allFiles.find((file) => file.path === path);
  }

  /** What lies under a note: a project's pages and cards, or a page's sub-pages. */
  under(note: NoteInfo): NoteInfo[] {
    const sub = note.id && this.byId.get(note.id) === note ? (this.children.get(note.id) ?? []) : [];
    return note.kind === "project" ? [...(this.inProject.get(note.project) ?? []), ...sub] : sub;
  }

  /** A project's journal days, the newest first. */
  projectDays(project: string): NoteInfo[] {
    return this.notes.filter((note) => note.kind === "journal" && note.project === project).sort((a, b) => (a.path < b.path ? 1 : -1));
  }

  tagged(tag: string): NoteInfo[] {
    return this.shown.filter((note) => note.tags.includes(tag)).sort(newest);
  }

  recent(most: number): NoteInfo[] {
    return this.shown
      .filter((note) => note.kind !== "project" && note.kind !== "journal" && !note.journal && changedAt(note) > 0)
      .sort(newest)
      .slice(0, most);
  }

  /** Every day that has a journal page or a captured line, the newest first. */
  days(): string[] {
    const days = new Set(this.lines.keys());
    for (const note of this.journal) if (journalDay(note)) days.add(journalDay(note));
    return [...days].sort().reverse();
  }

  journalPage(day: string): NoteInfo | undefined {
    return this.journal.find((note) => journalDay(note) === day);
  }

  /** The notes that link to `note`, the newest first, each with the line the link stands on. */
  backlinks(note: NoteInfo, resolves: (target: string, from: NoteInfo) => NoteInfo | undefined): { note: NoteInfo; context: string }[] {
    const out: { note: NoteInfo; context: string }[] = [];
    for (const from of this.shown) {
      if (from === note) continue;
      const link = from.links.find((l) => resolves(l.target, from) === note);
      if (link) out.push({ note: from, context: link.context });
    }
    return out.sort((a, b) => newest(a.note, b.note));
  }

  projectTitle(project: string): string {
    return [...this.projects, ...this.archived].find((note) => note.project === project)?.title ?? project;
  }

  /** Where a note lies, in a word or two. */
  placeOf(note: NoteInfo): string {
    if (note.project) return this.projectTitle(note.project);
    if (note.path.startsWith("inbox/")) return "Inbox";
    if (note.kind === "journal") return "Journal";
    if (note.kind === "chat") return "Chats";
    const folder = note.path.split("/").slice(0, -1).join("/");
    return folder === "library" ? "Library" : folder;
  }

  placeOfFile(file: FileInfo): string {
    const top = file.folder.split("/")[0]!;
    return file.project ? this.projectTitle(file.project) : ({ library: "Library", sources: "Sources", assets: "Attachments" }[top] ?? file.folder);
  }

  /** To-dos in notes, and notes tagged `task`. */
  tasks(done: boolean): TaskRow[] {
    const out: TaskRow[] = [];
    for (const note of this.shown) {
      if (note.kind === "chat") continue;
      if (note.tags.includes("task")) {
        const finished = /^done$/i.test(String(note.props.status ?? ""));
        const due = String(note.props.due ?? "").slice(0, 10);
        if (finished === done) out.push({ key: note.path, path: note.path, title: this.placeOf(note), text: note.title, done, ...(/^\d{4}-\d\d-\d\d$/.test(due) ? { due } : {}) });
      }
      for (const task of note.tasks) if (task.done === done && task.text) out.push(rowOf(note, task));
    }
    return out;
  }
}

const rowOf = (note: NoteInfo, task: NoteTask): TaskRow => ({
  key: `${note.path}:${task.line}`,
  path: note.path,
  title: note.title,
  text: task.text,
  done: task.done,
  line: task.line,
  ...(task.due ? { due: task.due } : {}),
  ...(task.at ? { at: task.at } : {}),
});

/** Tasks under Overdue, Today, Next 7 days, Later and No day; done ones by their day, the newest first. */
export function groupTasks(rows: readonly TaskRow[], today = dayOf(new Date())): TaskGroup[] {
  const week = addDays(today, 7);
  const names = ["Overdue", "Today", "Next 7 days", "Later", "No day"];
  const groups: TaskGroup[] = names.map((name) => ({ name, late: name === "Overdue", tasks: [] }));
  for (const row of rows) groups[!row.due ? 4 : row.due < today ? 0 : row.due === today ? 1 : row.due <= week ? 2 : 3]!.tasks.push(row);
  const when = (row: TaskRow) => `${row.due ?? ""} ${row.at ?? "99:99"}`;
  for (const group of groups) group.tasks.sort((a, b) => when(a).localeCompare(when(b)) || (a.title === b.title ? (a.line ?? 0) - (b.line ?? 0) : collator.compare(a.title, b.title)));
  return groups.filter((group) => group.tasks.length > 0);
}

/** "Today", "Tomorrow", "Monday", else "7 Oct" (with the year when it is another). */
export function dayName(day: string, today = dayOf(new Date()), style: "short" | "long" = "short"): string {
  const away = daysBetween(today, day);
  if (away === 0) return "Today";
  if (away === 1) return "Tomorrow";
  if (away === -1) return "Yesterday";
  const date = new Date(`${day}T12:00:00`);
  if (style === "short" && away > 1 && away < 7) return date.toLocaleDateString("en-GB", { weekday: "long" });
  const year = day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" as const };
  return date.toLocaleDateString("en-GB", style === "long" ? { weekday: "long", day: "numeric", month: "long", ...year } : { day: "numeric", month: "short", ...year });
}

function push<K>(map: Map<K, NoteInfo[]>, key: K, note: NoteInfo): void {
  const list = map.get(key);
  if (list) list.push(note);
  else map.set(key, [note]);
}

/** `list` with the ids that `order` names first, in that order. */
function arranged(order: readonly string[], list: NoteInfo[]): NoteInfo[] {
  if (order.length === 0) return list;
  const place = new Map(order.map((id, i) => [id, i]));
  const at = (note: NoteInfo) => place.get(note.id) ?? order.length;
  return [...list].sort((a, b) => at(a) - at(b));
}

function folderTree(notes: readonly NoteInfo[], files: readonly FileInfo[]): Folder[] {
  const root: Folder = { path: "", name: "", folders: [], notes: [], files: [], count: 0 };
  /** The folder with these names, made where it is not there, and counted. */
  const folderAt = (parts: readonly string[]): Folder => {
    let at = root;
    parts.forEach((name, i) => {
      let next = at.folders.find((folder) => folder.name === name);
      if (!next) at.folders.push((next = { path: parts.slice(0, i + 1).join("/"), name, folders: [], notes: [], files: [], count: 0 }));
      next.count++;
      at = next;
    });
    return at;
  };
  for (const note of notes) folderAt(note.path.split("/").slice(0, -1)).notes.push(note);
  for (const file of files) folderAt(file.folder.split("/")).files.push(file);
  const sort = (folder: Folder) => {
    folder.folders.sort((a, b) => collator.compare(a.name, b.name));
    folder.notes.sort(byTitle);
    folder.folders.forEach(sort);
  };
  sort(root);
  return root.folders;
}
