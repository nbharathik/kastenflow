// Search over the words on boards and in diagrams, for the browser preview.
// Inside the app the core does this (kasten-core's engine/things_search.rs).

import type { ThingHit, ThingPlace } from "../../../lib/vault/types";
import { titleOfPath } from "../../diagrams/names";
import { boardTitle, readCanvas } from "./memory-extras";

interface Things {
  path: string;
  title: string;
  kind: ThingHit["kind"];
  things: { node: string; words: string; place?: ThingPlace }[];
}

/** So one full board does not push every other out of the list. */
const MOST_OF_ONE = 3;

export function onBoard(path: string, text: string): Things {
  const canvas = readCanvas(text);
  const words = (of: object, key: string) => String((of as Record<string, unknown>)[key] ?? "");
  const nodes = canvas.nodes.map((n) => ({ node: words(n, "id"), words: ["text", "label", "url"].map((key) => words(n, key)).join(" ") }));
  const edges = canvas.edges.map((e) => ({ node: words(e, "fromNode"), words: words(e, "label") }));
  return { path, title: boardTitle(path, canvas), kind: "board", things: [...nodes, ...edges] };
}

export function inDiagram(path: string, xml: string): Things {
  const cells = [...new DOMParser().parseFromString(xml, "text/xml").querySelectorAll("[id][value], [id][label]")];
  const plain = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
  const pages = [...new Set(cells.map((c) => c.closest("diagram")))];
  /** Its own box on its page; a box inside another is told from that one's corner, which is near enough here. */
  const placeOf = (cell: Element): ThingPlace | undefined => {
    const box = cell.querySelector("mxGeometry");
    const [x, y, width, height] = ["x", "y", "width", "height"].map((key) => Number(box?.getAttribute(key) ?? 0)) as [number, number, number, number];
    return width > 0 && height > 0 ? { page: Math.max(0, pages.indexOf(cell.closest("diagram"))), x, y, width, height } : undefined;
  };
  const things = cells.map((c) => ({ node: c.getAttribute("id")!, words: plain(c.getAttribute("value") ?? c.getAttribute("label") ?? ""), place: placeOf(c) }));
  return { path, title: titleOfPath(path), kind: "diagram", things };
}

export function findThings(files: readonly Things[], query: string, limit: number): ThingHit[] {
  const asked = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (asked.length === 0) return [];
  const says = (words: string) => asked.every((word) => words.toLowerCase().includes(word));
  return files
    .flatMap(({ path, title, kind, things }) => {
      const on = things.filter((t) => says(t.words)).map((t): ThingHit => ({ path, title, kind, node: t.node, ...(t.place ? { place: t.place } : {}), snippet: t.words.trim().replace(/\s+/g, " ").slice(0, 140) }));
      const named = says(title) ? [{ path, title, kind, snippet: title }] : [];
      return [...named, ...on].slice(0, MOST_OF_ONE);
    })
    .slice(0, limit);
}
