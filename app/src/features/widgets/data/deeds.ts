// What a button would do, worked out from its lines before anything is done:
// the words it writes, the page they go in, and how that is said to a person.
// Nothing here writes.

import { dayFrom } from "../../../lib/dates";
import type { NoteMeta } from "../../../lib/vault/types";
import { directoryOf } from "../../workspace/links";
import { templateLabel, titleOf } from "../../workspace/names";
import { noteAt, templateName, templates } from "../../workspace/tree";
import { figure } from "../model/sums";
import { one, pick, yes } from "../model/table";
import type { Part, Value } from "../model/types";
import type { WidgetHost } from "../view/host";
import { projectNamed } from "./progress";

export type DeedKind = "add task" | "new page" | "journal line" | "tick list" | "untick list";

export interface Deed {
  kind: DeedKind;
  /** The to-do, the page's title or the line; empty while it is still to be asked for. */
  words: string;
  /** The page it writes in, or that a new page goes under; null for none. */
  page: NoteMeta | null;
  /** That page is the one the button stands in. */
  here: boolean;
  /** The project whose journal it writes in; null for the vault's own. */
  project: string | null;
  under: string | null;
  /** The template's name in the vault. */
  template: string | null;
  /** The words are asked for first. */
  asks: boolean;
}

export type Planned = { deed: Deed } | { why: string };

const WRITES: ReadonlySet<DeedKind> = new Set(["add task", "new page", "journal line"]);
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** `{{date}}` is today and `{name}` a value of the widget; a name that stands for nothing stays as it is written. */
export function filledIn(text: string, valueOf: (name: string) => Value | undefined, today = dayFrom()): string {
  return oneLine(
    text.replace(/\{\{\s*date\s*\}\}|\{([^{}]+)\}/gi, (whole, name: string | undefined) => {
      if (name === undefined) return today;
      const value = valueOf(name.trim().toLowerCase());
      return value === undefined ? whole : figure(value);
    }),
  );
}

/** The page called `title`, as a link written at `from` would find it. */
function pageCalled(notes: readonly NoteMeta[], title: string, from: string | null): NoteMeta | string {
  const near = from ? noteAt(notes, from) : undefined;
  if (title.toLowerCase() === "this" && near) return near;
  const found = directoryOf(notes).resolve(title, { path: from ?? "", project: near?.project ?? null });
  if (!found) return `There is no page called “${title}”`;
  return "note" in found ? found.note : `More than one page is called “${title}”`;
}

/** What pressing the button would do, or why it can do nothing. */
export function planned(part: Part, host: Pick<WidgetHost, "place" | "editable" | "pagePath">, valueOf: (name: string) => Value | undefined, notes: readonly NoteMeta[]): Planned {
  const kind = (pick(part, "do") ?? "add task") as DeedKind;
  if (!host.editable) return { why: "This page can only be read" };
  const words = filledIn(one(part, "text") ?? "", valueOf);
  const deed: Deed = {
    kind,
    words,
    page: null,
    here: false,
    project: null,
    under: oneLine((one(part, "under") ?? "").replace(/^\s*#{1,6}\s+/, "")) || null,
    template: null,
    asks: WRITES.has(kind) && (yes(part, "ask") || !words),
  };
  const to = one(part, "to")?.trim() ?? "";
  if (kind === "journal line") {
    if (!to) return { deed };
    const project = projectNamed(notes, to, host.pagePath);
    return project ? { deed: { ...deed, project } } : { why: `There is no project called “${to}”` };
  }
  if (to) {
    const page = pageCalled(notes, to, host.pagePath);
    if (typeof page === "string") return { why: page };
    deed.page = page;
    deed.here = page.path === host.pagePath;
  } else if (host.pagePath) {
    deed.page = noteAt(notes, host.pagePath) ?? null;
    deed.here = true;
  }
  if (kind === "new page") {
    const template = one(part, "template")?.trim().toLowerCase();
    if (!template) return { deed };
    const found = templates(notes).find((note) => [templateName(note), templateLabel(templateName(note)), note.title].some((name) => name.toLowerCase() === template));
    return found ? { deed: { ...deed, template: templateName(found) } } : { why: `There is no template called “${one(part, "template")}”` };
  }
  if (deed.page) return { deed };
  return { why: host.place === "chat" ? "Add it to a page first" : "Write something in this page first" };
}

/** What it does, in one sentence without its full stop: "Adds the to-do “Call Anna” here". */
export function tells(deed: Deed, words = deed.words): string {
  const { kind, page, here, under } = deed;
  const title = page ? `“${titleOf(page)}”` : "";
  const below = under ? `, under “${under}”` : "";
  switch (kind) {
    case "add task":
      return `Adds ${words ? `the to-do “${words}”` : "a to-do"} ${here ? "here" : `to ${title}`}${below}`;
    case "new page":
      return `Makes ${words ? `the page “${words}”` : "a new page"}${deed.template ? ` from the template “${templateLabel(deed.template)}”` : ""}${page && !here ? ` in ${title}` : ""}`;
    case "journal line":
      return `Adds ${words ? `“${words}”` : "a line"} to today's journal${deed.project ? " of the project" : ""}${below}`;
    default: {
      const where = under ? `under “${under}”${here ? "" : ` in ${title}`}` : here ? "in the first list below" : `in the first list of ${title}`;
      return `${kind === "tick list" ? "Ticks" : "Unticks"} every to-do ${where}`;
    }
  }
}
