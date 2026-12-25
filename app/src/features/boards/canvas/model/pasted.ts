// What a paste on a board is: pictures and files, web addresses, links to
// notes, or words for a sticky. Nothing here is fetched or written; state/paste.ts
// puts the answer on the board.

import type { BoardNode, NoteMeta } from "../../../../lib/vault/types";
import { parseKastenLink } from "../../../../lib/kasten-links";
import { directoryOf, linkParts, type Place } from "../../../workspace/links";
import { CARD, GAP, STICKY, overlaps, shownRect, type Rect } from "./geometry";
import type { Point } from "./placement";

/** What the clipboard holds that a board can use. */
export interface Clip {
  files: File[];
  text: string;
  html: string;
}

/** A card for a file of the vault, or for a web address. */
export type Target = { path: string } | { url: string };

export type Pasted = { kind: "files"; files: File[] } | { kind: "cards"; targets: Target[] } | { kind: "words"; text: string };

const ADDRESS = /^(?:https?:\/\/|www\.)[^\s<>"]+$/i;
const WIKI = /^!?\[\[([^\]\n]+)\]\]$/;
/** `[words](address)`, as "Copy link" writes some links. */
const MARKDOWN = /^\[[^\]\n]*\]\(([^()\s]+)\)$/;

/** Where one line leads, when it is an address or a link and nothing else. */
function targetOf(line: string, notes: readonly NoteMeta[], from: Place): Target | null {
  const wiki = WIKI.exec(line);
  if (wiki) {
    const found = directoryOf(notes).resolve(linkParts(wiki[1]!).target, from);
    return found && "note" in found ? { path: found.note.path } : null;
  }
  const address = MARKDOWN.exec(line)?.[1] ?? line;
  const link = parseKastenLink(address);
  if (link?.kind === "note") {
    const note = notes.find((n) => n.id === link.id);
    return note ? { path: note.path } : null;
  }
  if (link?.kind === "board") return { path: link.path };
  return ADDRESS.test(address) ? { url: /^www\./i.test(address) ? `https://${address}` : address } : null;
}

/** What `clip` puts on the board at `from`, or null when it holds nothing for one. */
export function pickPaste(clip: Clip, notes: readonly NoteMeta[], from: Place): Pasted | null {
  const text = clip.text.replace(/\r\n?/g, "\n").replace(/^\n+/, "").trimEnd();
  // An office app copies words as a picture too: then the words are meant. A picture copied from a page comes without words.
  if (clip.files.length > 0 && !(text && clip.html)) return { kind: "files", files: clip.files };
  if (!text) return null;
  const targets = text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => targetOf(line, notes, from));
  if (targets.every((target) => target !== null)) return { kind: "cards", targets };
  return { kind: "words", text };
}

const ITEM = /^(\s*)(?:[-*+•]|\d+[.)])\s+(\[[ xX]\]\s+)?(.*)$/;
/** More pieces than this stay on one sticky. */
const MOST = 200;

/** An item with the lines under it moved left, as far as they go together. */
function flush(part: string): string {
  const [head, ...under] = part.split("\n");
  const indent = Math.min(...under.map((line) => line.search(/\S/)));
  return [head, ...under.map((line) => line.slice(indent))].join("\n");
}

/** The parts a text falls into, to put on stickies of their own: the items of
 * a list (each with what is under it), paragraphs, or short lines. One part
 * when it does not fall apart. */
export function pieces(text: string): string[] {
  const lines = text.split("\n");
  const written = lines.filter((line) => line.trim());
  const first = ITEM.exec(written[0] ?? "");
  let parts: string[] = [];
  if (first && written.every((line) => ITEM.test(line) || /^\s/.test(line))) {
    const depth = first[1]!.length;
    for (const line of written) {
      const item = ITEM.exec(line);
      if (item && item[1]!.length <= depth) parts.push(item[2] ? `- ${item[2]}${item[3]}` : item[3]!);
      else parts[parts.length - 1] += `\n${line}`;
    }
    parts = parts.map(flush);
  } else {
    parts = text.split(/\n[^\S\n]*\n/);
    if (parts.length === 1 && lines.length > 2 && lines.every((line) => line.length <= 120)) parts = lines;
  }
  parts = parts.map((part) => part.replace(/^\n+/, "").trimEnd()).filter((part) => part.trim());
  return parts.length > 1 && parts.length <= MOST ? parts : [text];
}

/** How big a sticky is for its words: wider for a long text, and as tall as it needs. */
export function stickySize(text: string): { width: number; height: number } {
  const width = text.length > 3000 ? 640 : text.length > 500 ? 420 : STICKY.width;
  // 14 px words in lines of about 20 px, with the sticky's own padding (the core's text_fit.rs counts alike).
  const perLine = Math.floor((width - 30) / 7.2);
  const lines = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
  return { width, height: Math.max(STICKY.height, 26 + lines * 21) };
}

/** Things of these sizes in rows of up to four, from `at`, and the box round them. */
export function inRows(sizes: readonly { width: number; height: number }[], at: Point): { spots: Point[]; box: Rect } {
  const columns = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(sizes.length))));
  const wide = Math.max(CARD.width / 2, ...sizes.map((s) => s.width));
  const spots: Point[] = [];
  let y = at.y;
  let bottom = at.y;
  sizes.forEach((size, i) => {
    if (i > 0 && i % columns === 0) y = bottom + GAP;
    spots.push({ x: at.x + (i % columns) * (wide + GAP), y });
    bottom = Math.max(bottom, y + size.height);
  });
  return { spots, box: { x: at.x, y: at.y, width: Math.min(columns, sizes.length) * (wide + GAP) - GAP, height: bottom - at.y } };
}

/** The nearest corner to `box` where it covers nothing on the board; sections are ground, not things. */
export function clearCorner(nodes: readonly BoardNode[], box: Rect): Point {
  const there = nodes.filter((n) => n.kind !== "group").map(shownRect);
  const air = 12;
  const free = (at: Point) => !there.some((r) => overlaps({ x: at.x - air, y: at.y - air, width: box.width + 2 * air, height: box.height + 2 * air }, r));
  const start = { x: Math.round(box.x), y: Math.round(box.y) };
  if (free(start)) return start;
  for (let ring = 1; ring <= 60; ring++) {
    let best: Point | null = null;
    for (let i = -ring; i <= ring; i++) {
      for (const [dx, dy] of [[ring, i], [i, ring], [-ring, i], [i, -ring]] as const) {
        const at = { x: start.x + dx * GAP, y: start.y + dy * GAP };
        if (free(at) && (!best || Math.hypot(at.x - start.x, at.y - start.y) < Math.hypot(best.x - start.x, best.y - start.y))) best = at;
      }
    }
    if (best) return best;
  }
  return start;
}
