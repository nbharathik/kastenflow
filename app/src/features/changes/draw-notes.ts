// What a change does to a block besides its words, said in a few of them:
// "Now a heading", "Ticked", "Other link".

import type { Mark, Node } from "@milkdown/kit/prose/model";

import { SPELLING } from "../pages/editor/content";

/** The attributes of one that the other has otherwise, but for how they are written in the file. */
const differing = (a: Node, b: Node) => Object.keys(b.attrs).filter((name) => !SPELLING.has(name) && JSON.stringify(a.attrs[name]) !== JSON.stringify(b.attrs[name]));

/** What a block is, for "Now …". */
export function kindOf(node: Node, list: Node | null): string {
  switch (node.type.name) {
    case "heading":
      return `heading ${node.attrs.level}`;
    case "list_item":
      return typeof node.attrs.checked === "boolean" ? "a to-do" : list?.type.name === "ordered_list" ? "numbered" : "a bullet";
    case "blockquote":
      return "a quote";
    case "callout":
      return "a callout";
    case "toggle":
      return "a toggle";
    default:
      return "plain text";
  }
}

const NAMES: Record<string, Record<string, string>> = {
  callout: { kind: "Other kind of callout", fold: "Folds otherwise" },
  toggle: { open: "Starts folded otherwise" },
  columns: { ratio: "Other column widths" },
  table_cell: { alignment: "Aligned otherwise" },
  table_header: { alignment: "Aligned otherwise" },
  "image-block": { src: "Other picture", caption: "Other caption", ratio: "Other size", alt: "Other description" },
};

/** What is said of two blocks of one kind that have other attributes; null when they have not. */
export function noteOf(was: Node, now: Node, lists: { was: Node | null; now: Node | null }, turned: (into: string) => string): string | null {
  if (was.type !== now.type) return turned(now.type.name === "ordered_list" ? "numbered" : "bullets");
  const names = differing(was, now);
  const type = now.type.name;
  if (type === "list_item") {
    const [a, b] = [was.attrs.checked as unknown, now.attrs.checked as unknown];
    if (typeof a === "boolean" && typeof b === "boolean" && a !== b) return b ? "Ticked" : "Not ticked";
    if (typeof a !== typeof b && (typeof a === "boolean" || typeof b === "boolean")) return turned(kindOf(now, lists.now));
    return lists.was && lists.now && lists.was.type !== lists.now.type ? turned(kindOf(now, lists.now)) : null;
  }
  if (type === "heading") return names.includes("level") ? turned(kindOf(now, null)) : null;
  if (type === "code_block") return names.includes("language") ? turned(String(now.attrs.language || "plain code")) : null;
  const known = names.find((name) => NAMES[type]?.[name]);
  return known ? NAMES[type]![known]! : names.length > 0 ? "Formatting" : null;
}

const saidOf = (mark: Mark) => mark.type.name + JSON.stringify(mark.attrs);

/** What is said of the same words with other formatting; null when it is the same. */
export function markNote(was: readonly Mark[], now: readonly Mark[]): string | null {
  const [a, b] = [new Set(was.map(saidOf)), new Set(now.map(saidOf))];
  if (a.size === b.size && [...a].every((one) => b.has(one))) return null;
  const others = (marks: readonly Mark[], than: Set<string>) => marks.filter((mark) => !than.has(saidOf(mark))).map((mark) => mark.type.name);
  const [gone, come] = [others(was, b), others(now, a)];
  return gone.join() === "link" && come.join() === "link" ? "Other address" : "Formatting";
}
