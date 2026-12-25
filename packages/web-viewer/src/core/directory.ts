// Where a link goes, by the desktop app's rules: a path first, then a title
// without regard to case; of several notes with one title, the one in the
// same project.

import { webAddress, type FileKind, type Picture, type Resolver, type Target, vaultPath } from "../render/index";
import { isDay } from "./dates";
import type { NoteInfo } from "./note";
import { fileKind, fileTitle, isNote, namesFile, withoutEnding } from "./paths";

const pathKey = (path: string) => withoutEnding(path.trim().toLowerCase());
const titleKey = (title: string) => title.trim().toLowerCase();

export type Found = { note: NoteInfo } | { choices: NoteInfo[] } | null;

export class Directory {
  readonly byPath = new Map<string, NoteInfo>();
  private readonly byId = new Map<string, NoteInfo>();
  private readonly byTitle = new Map<string, NoteInfo[]>();
  private readonly byName = new Map<string, string[]>();
  private readonly files = new Map<string, string>();

  /** `files` are the paths of everything visible in the vault that is no note. */
  constructor(notes: Iterable<NoteInfo>, files: Iterable<string>) {
    for (const note of notes) {
      // Of `a.md` and `a.markdown` the first has the short name.
      const key = pathKey(note.path);
      if (!this.byPath.has(key) || note.path.endsWith(".md")) this.byPath.set(key, note);
      if (note.id && !this.byId.has(note.id)) this.byId.set(note.id, note);
      const list = this.byTitle.get(titleKey(note.title));
      if (list) list.push(note);
      else this.byTitle.set(titleKey(note.title), [note]);
    }
    for (const list of this.byTitle.values()) list.sort((a, b) => (a.path < b.path ? -1 : 1));
    for (const path of files) {
      this.files.set(path.toLowerCase(), path);
      const name = (path.split("/").pop() ?? path).toLowerCase();
      const list = this.byName.get(name);
      if (list) list.push(path);
      else this.byName.set(name, [path]);
    }
  }

  note(path: string): NoteInfo | undefined {
    return this.byPath.get(pathKey(path));
  }

  withId(id: string): NoteInfo | undefined {
    return this.byId.get(id);
  }

  resolve(target: string, from: { path: string; project: string }): Found {
    const wanted = target.trim();
    if (wanted.includes("/") || isNote(wanted)) {
      const note = this.note(wanted);
      if (note) return { note };
    }
    const all = this.byTitle.get(titleKey(wanted)) ?? [];
    if (all.length < 2) return all[0] ? { note: all[0] } : null;
    const others = all.filter((note) => note.path !== from.path);
    const candidates = others.length > 0 ? others : all;
    if (candidates.length === 1) return { note: candidates[0]! };
    const near = candidates.filter((note) => note.project === from.project);
    return near.length === 1 ? { note: near[0]! } : { choices: near.length > 0 ? near : candidates };
  }

  /** A file by its path, or by its name when only one has it. */
  file(target: string, from: string): string | undefined {
    const exact = this.files.get(target.toLowerCase());
    if (exact) return exact;
    const relative = vaultPath(from, target);
    const beside = relative ? this.files.get(relative.toLowerCase()) : undefined;
    if (beside) return beside;
    const named = target.includes("/") ? [] : (this.byName.get(target.toLowerCase()) ?? []);
    // Of files with the same name the app takes the one kept with the pictures and papers.
    return named.length === 1 ? named[0] : named.find((path) => path.startsWith("assets/"));
  }

  /** What the renderer asks, for the note at `from`. */
  resolver(from: { path: string; project: string }, cite?: Resolver["cite"]): Resolver {
    const noteTarget = (note: NoteInfo, heading: string): Target => ({
      to: "note",
      path: note.path,
      title: note.title,
      ...(note.icon ? { icon: note.icon } : {}),
      ...(heading ? { heading } : {}),
    });
    const fileTarget = (path: string): Target => {
      const kind: FileKind = fileKind(path);
      return kind === "database" ? { to: "tag", tag: fileTitle(path) } : { to: "file", path, kind, title: fileTitle(path) };
    };
    const link = (href: string): Target => {
      if (/^kasten:/i.test(href)) return this.appLink(href, noteTarget, fileTarget);
      const [address = "", heading = ""] = href.split("#");
      const path = vaultPath(from.path, address);
      if (path && isNote(path)) {
        const note = this.note(path);
        if (note) return noteTarget(note, decoded(heading));
      }
      const file = path ? this.files.get(path.toLowerCase()) : undefined;
      return file ? fileTarget(file) : { to: "nowhere", title: href };
    };
    return {
      wiki: (target, heading) => {
        if (namesFile(target)) {
          const file = this.file(target, from.path);
          if (file) return fileTarget(file);
        }
        const found = this.resolve(target, from);
        if (found && "note" in found) return noteTarget(found.note, heading);
        if (found) return { to: "choice", title: target, choices: found.choices.map(({ path, title }) => ({ path, title })) };
        // A day with no page yet is still a day: its captured lines may be there.
        return isDay(target) ? { to: "note", path: `journal/${target.slice(0, 4)}/${target}.md`, title: target } : { to: "nowhere", title: target };
      },
      link,
      picture: (src): Picture => {
        const path = vaultPath(from.path, src);
        const file = path ? this.files.get(path.toLowerCase()) : undefined;
        return file ? { from: "vault", path: file } : { from: "nowhere" };
      },
      ...(cite ? { cite } : {}),
    };
  }

  /** `kasten:note/<id>#heading` and its kin, the app's own addresses. */
  private appLink(href: string, noteTarget: (note: NoteInfo, heading: string) => Target, fileTarget: (path: string) => Target): Target {
    const match = /^kasten:(note|pdf|board|deck)\/([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i.exec(href.trim());
    if (!match) return { to: "nowhere", title: href };
    const name = decoded(match[2]!);
    if (match[1]!.toLowerCase() === "note") {
      const note = this.withId(name);
      const section = new URLSearchParams(match[3] ?? "").get("section");
      return note ? noteTarget(note, section ?? decoded(match[4] ?? "")) : { to: "nowhere", title: "A page that is not here" };
    }
    const file = this.files.get(name.toLowerCase());
    return file ? fileTarget(file) : { to: "nowhere", title: fileTitle(name) };
  }
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The addresses a line of text holds, to offer a shared link as a link. */
export const addressIn = (text: string): string | null => {
  const match = /https?:\/\/[^\s<>"']+/i.exec(text);
  return match ? webAddress(match[0].replace(/[).,;:!?]+$/, "")) : null;
};

