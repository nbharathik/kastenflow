// Layouts for a project's page: its views put beside what is written. Each
// takes the page's Markdown and gives the new one, in which every byte that was
// there is still there: the text goes into a column as it is, or stays whole
// below where it cannot stand in one (it has columns of its own, which do not
// nest, or something in it is not closed and would take the columns' end with
// it). A view the page shows already is not put in again. Pure functions.

import { viewLink } from "../../pages/editor/project-view";

export type LayoutId = "board-notes" | "timeline-tasks" | "sub-pages";

export interface LayoutDef {
  id: LayoutId;
  name: string;
  hint: string;
}

export const LAYOUTS: readonly LayoutDef[] = [
  { id: "board-notes", name: "Board + notes", hint: "Tasks by status, your text beside them" },
  { id: "timeline-tasks", name: "Timeline + tasks", hint: "Dates on top, tasks and text under them" },
  { id: "sub-pages", name: "Sub-pages in two columns", hint: "Links to the project's pages, side by side" },
];

/** The lines of `body` outside code blocks, and whether the last code block was left open. */
function openLines(body: string): { lines: string[]; open: boolean } {
  const lines: string[] = [];
  let fence: { mark: string; size: number } | null = null;
  for (const line of body.split(/\r?\n/)) {
    const m = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (m && m[1]![0] === fence.mark && m[1]!.length >= fence.size && !m[2]!.trim()) fence = null;
    } else if (m && !(m[1]![0] === "`" && m[2]!.includes("`"))) fence = { mark: m[1]![0]!, size: m[1]!.length };
    else lines.push(line);
  }
  return { lines, open: fence !== null };
}

const count = (text: string, what: RegExp) => text.match(what)?.length ?? 0;

/** Whether `body` can stand in a column without changing what it or the columns say. */
export function fitsColumn(body: string): boolean {
  const { lines, open } = openLines(body);
  const text = lines.join("\n");
  if (open || /<!--\s*\/?columns?\b/i.test(text)) return false;
  if (count(text, /<!--/g) !== count(text, /-->/g) || /<(?:pre|script|style|textarea)\b/i.test(text)) return false;
  if (count(text, /<details\b/gi) !== count(text, /<\/details>/gi)) return false;
  return count(text, /^\s*\$\$\s*$/gm) % 2 === 0;
}

/** What the links of `body` name, in lower case: `trip plan`, `trip#view:board`. */
export function linkTargets(body: string): Set<string> {
  const found = new Set<string>();
  for (const m of openLines(body).lines.join("\n").matchAll(/\[\[([^[\]]+)\]\]/g)) {
    const target = m[1]!.split("|")[0]!.toLowerCase();
    const hash = target.indexOf("#");
    const page = (hash < 0 ? target : target.slice(0, hash)).trim();
    found.add(hash < 0 ? page : `${page}#${target.slice(hash + 1).trim().replace(/^view:\s+/, "view:")}`);
    if (page) found.add(page);
  }
  return found;
}

/** A page a layout can link: the link's inside, and the names other links may have for it. */
export interface PageToLink {
  link: string;
  names: readonly string[];
}

/** The body of `project`'s page with the layout, or null when there is nothing to add to it. */
export function withLayout(body: string, id: LayoutId, project: PageToLink, pages: readonly PageToLink[] = []): string | null {
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  const gap = eol + eol;
  const linked = linkTargets(body);
  /** `parts` with a blank line between them, then `body` as it is. */
  const above = (parts: readonly string[]) => (parts.length === 0 ? null : body === "" ? parts.join(gap) + eol : parts.join(gap) + gap + body);
  const columns = (ratio: string, left: string, right: string) => {
    // The end mark needs an empty line before it, whatever the text ends with.
    const end = right === "" ? "" : /(?:\r?\n)[ \t]*(?:\r?\n)[ \t]*$/.test(right) ? "" : /\r?\n$/.test(right) ? eol : gap;
    return `<!-- columns${ratio} -->${gap}${left}${gap}<!-- column -->${gap}${right}${end}<!-- /columns -->`;
  };
  const embed = (view: string) => `![[${viewLink(project.link, view)}]]`;
  const missing = (view: string) => !["", ...project.names].some((name) => linked.has(viewLink(name, view).toLowerCase()));
  const holds = fitsColumn(body);

  if (id === "board-notes") {
    if (!missing("Board")) return null;
    return holds ? columns(" 60/40", embed("Board"), body) + eol : above([embed("Board")]);
  }
  if (id === "timeline-tasks") {
    const top = missing("Timeline") ? [embed("Timeline")] : [];
    if (!missing("Tasks")) return above(top);
    return holds ? [...top, columns("", embed("Tasks"), body)].join(gap) + eol : above([...top, embed("Tasks")]);
  }
  const fresh = pages.filter((p) => !p.names.some((name) => linked.has(name.trim().toLowerCase())));
  if (fresh.length === 0) return null;
  const half = Math.ceil(fresh.length / 2);
  const links = (some: readonly PageToLink[]) => some.map((p) => `[[${p.link}]]`).join(gap);
  return above([columns("", links(fresh.slice(0, half)), links(fresh.slice(half)))]);
}
