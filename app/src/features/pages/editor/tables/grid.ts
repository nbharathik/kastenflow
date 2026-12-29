// A table node as plain text: what its cells say, and how each column aligns.

import type { Node } from "@milkdown/kit/prose/model";

import { parseWikiTarget } from "../links";
import type { Align } from "./cells";

export interface Grid {
  header: string[];
  rows: string[][];
  align: Align[];
}

/** What an atom inside a cell reads as. */
function leafText(node: Node): string {
  switch (node.type.name) {
    case "wiki_link": {
      const target = parseWikiTarget(String(node.attrs.value ?? ""));
      return target.alias || target.title;
    }
    case "math_inline":
      return String(node.attrs.value ?? "");
    case "image":
      return String(node.attrs.alt ?? "");
    case "hardbreak":
      return " ";
    default:
      return "";
  }
}

/** A cell's text: its words, with links and equations as they read. */
export function cellText(cell: Node): string {
  return cell.textBetween(0, cell.content.size, " ", leafText).replace(/\s+/g, " ").trim();
}

/** An address after the words it stands behind; alone where they are the address. */
const withAddress = (words: string, href: string): string => (!href || words === href || `https://${words}` === href || `http://${words}` === href ? href || words : `${words} (${href})`);

/** A cell's text with the addresses its links and pictures hold, for where the cell itself goes away. */
export function cellValue(cell: Node): string {
  let out = "";
  let open = { href: "", words: "" };
  const close = () => {
    out += withAddress(open.words, open.href);
    open = { href: "", words: "" };
  };
  cell.descendants((node) => {
    if (!node.isLeaf) return true;
    const href = String(node.marks.find((mark) => mark.type.name === "link")?.attrs.href ?? "");
    if (href !== open.href) close();
    open.href = href;
    open.words += node.isText ? node.text : node.type.name === "image" ? withAddress(leafText(node), String(node.attrs.src ?? "")).trim() : leafText(node);
    return false;
  });
  close();
  return out.replace(/\s+/g, " ").trim();
}

const alignment = (cell: Node): Align => {
  const value = cell.attrs.alignment;
  return value === "left" || value === "center" || value === "right" ? value : null;
};

/** `read` says what a cell under the header reads as. */
export function gridOf(table: Node, read = cellText): Grid {
  const lines: Node[][] = [];
  table.forEach((row) => {
    const cells: Node[] = [];
    row.forEach((cell) => void cells.push(cell));
    lines.push(cells);
  });
  const [head = [], ...body] = lines;
  return { header: head.map(cellText), rows: body.map((cells) => cells.map(read)), align: head.map(alignment) };
}
