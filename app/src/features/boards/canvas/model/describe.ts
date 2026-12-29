// A thing on the board in words, for whoever hears the board: its kind, what
// it says, its colour, the section it is in, and what it is connected to.

import type { BoardEdge, BoardNode } from "../../../../lib/vault/types";
import { colorName } from "../colors";
import { homes } from "./by-keys";
import { flowKind, type FlowKind } from "./flow";
import { insideCount } from "./sections";

const KINDS: Record<FlowKind, string> = { card: "Card", sticky: "Sticky", shape: "Shape", drawing: "Drawing", section: "Section", link: "Link", image: "Picture", diagram: "Diagram", board: "Whiteboard", file: "File" };

/** A name is cut here: the whole text is read when the thing is opened. */
const LONGEST = 160;
const short = (text: string, most = LONGEST) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

export const kindName = (node: BoardNode): string => KINDS[flowKind(node)];

/** What a thing says, in one line; nothing for a drawing or an empty sticky. */
export function wordsOn(node: BoardNode): string {
  if (node.draw) return "";
  const said = node.kind === "file" ? (node.title ?? node.file?.slice(node.file.lastIndexOf("/") + 1)) : node.kind === "link" ? node.url : node.kind === "group" ? node.label : node.text;
  return (said ?? "").replace(/\s+/g, " ").trim();
}

/** The shortest name that tells a thing from the others. */
export function nameOf(node: BoardNode): string {
  const words = wordsOn(node);
  return words ? `“${short(words, 60)}”` : `an empty ${kindName(node).toLowerCase()}`.replace("an empty drawing", "a drawing");
}

/** Up to three names, and how many more. */
function some(names: string[]): string {
  const shown = names.slice(0, 3);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "");
}

export function describeNode(node: BoardNode, nodes: readonly BoardNode[], edges: readonly BoardEdge[]): string {
  const words = wordsOn(node);
  const parts = [`${kindName(node)}${words ? `: ${short(words)}` : node.draw ? "" : ", empty"}`];
  if (node.missing) parts.push("its file is missing");
  if (node.color) parts.push(colorName(node.color).toLowerCase());
  if (node.kind === "group") {
    const count = insideCount(nodes, node);
    parts.push(`${count === 1 ? "1 thing" : `${count} things`} in it`);
    if (node.collapsed) parts.push("folded");
  }
  const home = homes(nodes).get(node.id);
  const section = home && nodes.find((n) => n.id === home);
  if (section) parts.push(`in the section ${section.label?.trim() || "without a name"}`);
  if (node.locked) parts.push("locked against assistants");
  const named = (id: string) => {
    const other = nodes.find((n) => n.id === id);
    return other ? [nameOf(other)] : [];
  };
  const out = edges.filter((e) => e.from === node.id).flatMap((e) => named(e.to));
  const back = edges.filter((e) => e.to === node.id).flatMap((e) => named(e.from));
  if (out.length + back.length > 0) parts.push(out.length + back.length === 1 ? "1 connection" : `${out.length + back.length} connections`);
  if (out.length) parts.push(`to ${some(out)}`);
  if (back.length) parts.push(`from ${some(back)}`);
  return parts.join(", ");
}

export function describeEdge(edge: BoardEdge, nodes: readonly BoardNode[]): string {
  const name = (id: string) => {
    const node = nodes.find((n) => n.id === id);
    return node ? nameOf(node) : "nothing";
  };
  return `Connection from ${name(edge.from)} to ${name(edge.to)}${edge.label ? `: ${edge.label}` : ""}`;
}
