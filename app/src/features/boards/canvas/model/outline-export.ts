// A board as a Markdown outline, to copy: its title, what sits outside any
// section as a list, then each section as a heading (a section inside another
// one a level down, right after it) over a list of what it holds, and the
// connections last. Stickies and shapes keep every line, cards are links to
// their notes, pictures and other files links by name. What has no words
// (drawings, empty stickies) cannot be there, and is counted.

import type { BoardEdge, BoardNode } from "../../../../lib/vault/types";
import { area, holds, rectOf, shownRect } from "./geometry";
import { isPagePath } from "../../../../lib/vault/note-name";

/** How a note's card is written: a link to its note. */
export type LinkFor = (file: string, title: string | undefined) => string;

export interface Outline {
  text: string;
  /** What is on the board and not in the outline. */
  drawings: number;
  empty: number;
}

/** The first line of `text` that has words in it. */
export const firstLine = (text: string): string => text.split("\n").map((line) => line.trim()).find(Boolean) ?? "";

const nameOf = (file: string) => file.slice(file.lastIndexOf("/") + 1);
/** A link's destination from the vault's top, with nothing in it that would end the link. */
const address = (file: string) => `/${encodeURI(file).replace(/[()#?]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`;

/** Every line of a sticky or a shape: the first as the item, the rest under it. */
function linesOf(text: string): string[] {
  const written = text.split(/\r?\n/).filter((line) => line.trim());
  const rest = written.slice(1);
  const least = Math.min(...rest.map((line) => line.search(/\S/)));
  const bare = (line: string) => line.trim().replace(/^#{1,6}\s+/, "");
  const [first] = written;
  if (first === undefined) return [];
  return [
    `- ${bare(first).replace(/^[-*+]\s+/, "")}`,
    ...rest.map((line) => {
      const words = bare(line);
      const inner = " ".repeat(2 + line.search(/\S/) - least);
      return `${inner}${/^(?:[-*+]|\d+[.)])\s/.test(words) ? words : `- ${words}`}`;
    }),
  ];
}

/** The lines a node is in the outline; none when it has no words. */
function itemOf(node: BoardNode, link: LinkFor): string[] {
  if (node.kind === "file") {
    const file = node.file ?? "";
    if (node.missing) return [`- ${node.title ?? nameOf(file)} (missing)`];
    if (isPagePath(file) || file.endsWith(".canvas")) return [`- ${link(file, node.title)}`];
    return [`- [${nameOf(file).replace(/[[\]]/g, "\\$&")}](${address(file)})`];
  }
  if (node.kind === "link") return node.url ? [`- [${node.url}](${node.url})`] : [];
  return node.kind === "text" && !node.draw ? linesOf(node.text ?? "") : [];
}

/** What a connection calls the thing at its end. */
function calledIn(node: BoardNode | undefined, link: LinkFor): string {
  if (!node) return "?";
  if (node.kind === "group") return node.label?.trim() || "Section";
  if (node.draw) return "a drawing";
  return itemOf(node, link)[0]?.slice(2) ?? (node.shape ? "an empty shape" : "an empty sticky");
}

/** The smallest section holding `node`, if one does. */
function holder(sections: readonly BoardNode[], node: BoardNode): BoardNode | null {
  let best: BoardNode | null = null;
  for (const section of sections) {
    if (section.id === node.id || !holds(rectOf(section), node.kind === "group" ? rectOf(node) : shownRect(node))) continue;
    if (!best || area(rectOf(section)) < area(rectOf(best))) best = section;
  }
  return best;
}

const byPlace = (a: BoardNode, b: BoardNode) => a.y - b.y || a.x - b.x;

export function boardOutline(title: string, nodes: readonly BoardNode[], link: LinkFor, edges: readonly BoardEdge[] = []): Outline {
  const sections = nodes.filter((n) => n.kind === "group").sort(byPlace);
  const inside = new Map<string | null, BoardNode[]>();
  for (const node of [...nodes].sort(byPlace)) {
    const at = holder(sections, node)?.id ?? null;
    inside.set(at, [...(inside.get(at) ?? []), node]);
  }
  const lines = [`# ${title}`, ""];
  let drawings = 0;
  let empty = 0;
  const write = (at: string | null, level: number) => {
    const held = inside.get(at) ?? [];
    const items = held.flatMap((node) => {
      if (node.kind === "group") return [];
      const item = itemOf(node, link);
      if (item.length === 0 && node.draw) drawings++;
      else if (item.length === 0) empty++;
      return item;
    });
    if (items.length > 0) lines.push(...items, "");
    for (const section of held.filter((n) => n.kind === "group")) {
      lines.push(`${"#".repeat(Math.min(6, level))} ${section.label?.trim() || "Section"}`, "");
      write(section.id, level + 1);
    }
  };
  write(null, 2);
  if (edges.length > 0) {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    lines.push("## Connections", "");
    for (const edge of edges) {
      const [from, to] = [edge.fromEnd === "arrow", edge.toEnd !== "none"];
      const arrow = from && to ? "↔" : from ? "←" : to ? "→" : "–";
      const label = edge.label?.replace(/\s+/g, " ").trim();
      lines.push(`- ${calledIn(byId.get(edge.from), link)} ${arrow} ${calledIn(byId.get(edge.to), link)}${label ? `: ${label}` : ""}`);
    }
  }
  return { text: `${lines.join("\n").trimEnd()}\n`, drawings, empty };
}

/** What the outline does not have, for the notice; "" when it has everything. */
export function leftOut({ drawings, empty }: Outline): string {
  const parts = [drawings ? `${drawings} ${drawings === 1 ? "drawing" : "drawings"}` : "", empty ? `${empty} empty ${empty === 1 ? "sticky or shape" : "stickies and shapes"}` : ""].filter(Boolean);
  if (parts.length === 0) return "";
  return `${parts.join(" and ")} ${drawings + empty === 1 ? "is" : "are"} not in it`;
}
