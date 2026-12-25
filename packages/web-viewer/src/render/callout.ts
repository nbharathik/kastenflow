// `> [!tip] Title`, as the desktop app and Obsidian write callouts.

import type { Md } from "./markdown";
import type { Callout, Color } from "./tree";

const KINDS: Record<string, [icon: string, label: string, tone: Color]> = {
  note: ["📝", "Note", "blue"],
  info: ["ℹ️", "Info", "blue"],
  todo: ["☑️", "To-do", "blue"],
  tip: ["💡", "Tip", "gray"],
  hint: ["💡", "Hint", "gray"],
  important: ["📌", "Important", "purple"],
  abstract: ["📄", "Abstract", "blue"],
  summary: ["📄", "Summary", "blue"],
  success: ["✅", "Success", "green"],
  done: ["✅", "Done", "green"],
  question: ["❓", "Question", "yellow"],
  faq: ["❓", "FAQ", "yellow"],
  warning: ["⚠️", "Warning", "orange"],
  caution: ["⚠️", "Caution", "orange"],
  failure: ["❌", "Failure", "red"],
  danger: ["⛔", "Danger", "red"],
  error: ["⛔", "Error", "red"],
  bug: ["🐞", "Bug", "red"],
  example: ["🧪", "Example", "purple"],
  quote: ["💬", "Quote", "gray"],
};

export function calloutKind(kind: string): Callout {
  const known = Object.hasOwn(KINDS, kind.toLowerCase()) ? KINDS[kind.toLowerCase()] : undefined;
  const [icon, label, tone] = known ?? ["💡", kind || "Callout", "gray" as const];
  return { icon, label, tone };
}

const HEADER = /^\[!([A-Za-z][\w-]*)\]([+-]?)(?:[ \t]+(.*?))?[ \t]*$/;

const hasBreak = (node: Md): boolean => node.type === "break" || (node.value ?? "").includes("\n") || (node.children ?? []).some(hasBreak);

/** The first paragraph without its first line: null when nothing is left, undefined when that line ends inside a mark. */
function afterFirstLine(paragraph: Md): Md | null | undefined {
  const kids = paragraph.children ?? [];
  for (let i = 0; i < kids.length; i++) {
    const kid = kids[i]!;
    if (kid.type === "break") return kids.length > i + 1 ? { ...paragraph, children: kids.slice(i + 1) } : null;
    if (kid.type === "text" && kid.value?.includes("\n")) {
      const tail = kid.value.slice(kid.value.indexOf("\n") + 1);
      // The rest of a cut text has no place of its own in the source any more.
      const rest: Md[] = [...(tail ? [{ type: "text", value: tail }] : []), ...kids.slice(i + 1)];
      return rest.length > 0 ? { ...paragraph, children: rest } : null;
    }
    if (hasBreak(kid)) return undefined;
  }
  return null;
}

export interface CalloutParts {
  kind: string;
  fold: "" | "open" | "closed";
  /** The title as Markdown. */
  title: string;
  children: Md[];
}

/** The callout a quote is, or null for a plain quote. */
export function calloutOf(quote: Md, src: string): CalloutParts | null {
  const first = quote.children?.[0];
  const start = first?.position?.start.offset;
  if (first?.type !== "paragraph" || start === undefined) return null;
  // The line as written decides, so an escaped `\[!note]` stays a quote.
  const end = src.slice(start, start + 2000).search(/[\r\n]/);
  const match = HEADER.exec(end < 0 ? src.slice(start, start + 2000) : src.slice(start, start + end));
  if (!match) return null;
  const body = afterFirstLine(first);
  if (body === undefined) return null;
  return {
    kind: match[1]!,
    fold: match[2] === "-" ? "closed" : match[2] === "+" ? "open" : "",
    title: match[3] ?? "",
    children: [...(body ? [body] : []), ...quote.children!.slice(1)],
  };
}
