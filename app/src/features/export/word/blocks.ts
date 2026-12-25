// The blocks of a page as Word's paragraphs and tables.

import type { Block, Inline, Item } from "@kastenflow/web-viewer/render";

import { INK, TONE } from "./colors";
import { fromRight, hasRight } from "./language";
import { LAST_LEVEL, STEP, type Numbering } from "./numbering";
import { linked, run, runsOf, type Desk, type Look } from "./runs";
import { cellOf, gridOf, tableOf, tableSize, tableWidths } from "./tables";
import { textOf } from "./text";
import { el, esc, val } from "./xml";

export interface Office extends Desk {
  numbering: Numbering;
  /** A new number, unique in the file, for a bookmark or a control. */
  id(): number;
  /** The style of the heading of this level on this page. */
  headingStyle(level: number): string;
  /** The bookmark of a heading by its id, or null for one that has none. */
  headingName(id: string): string | null;
  /** How high a picture may be. */
  height: number;
}

/** Where a block stands: how far in and how wide (in twentieths of a point), and how deep in lists. */
export interface Place {
  left: number;
  width: number;
  depth: number;
  /** The style of a plain paragraph here, when it is not the page's own. */
  style?: string;
  look: Look;
}

export interface Paragraph {
  style?: string | undefined;
  keep?: boolean;
  /** Begins a new page. */
  fresh?: boolean;
  list?: { id: number; level: number };
  left?: number;
  hanging?: number;
  align?: "left" | "right" | "center" | null | undefined;
  /** What it reads, to know which way it is written. */
  words?: string;
}

/** A paragraph with its settings in the order Word's format asks for. */
export function paragraph(about: Paragraph, inside: string): string {
  const { style, keep, fresh, list, left = 0, hanging = 0, align, words = "" } = about;
  const settings =
    (style ? val("w:pStyle", style) : "") +
    (keep ? "<w:keepNext/>" : "") +
    (fresh ? "<w:pageBreakBefore/>" : "") +
    (list ? el("w:numPr", null, val("w:ilvl", list.level) + val("w:numId", list.id)) : "") +
    (hasRight(words) && fromRight(words) ? "<w:bidi/>" : "") +
    (left || hanging ? el("w:ind", { "w:left": left, "w:hanging": hanging || null }) : "") +
    (align && align !== "left" ? val("w:jc", align) : "");
  return el("w:p", null, (settings ? el("w:pPr", null, settings) : "") + inside);
}

/** A thin line of air. Word joins two tables that touch, and wants a paragraph at the end of every cell. */
export const GAP = paragraph({ style: "Gap" }, "");

const BOX = "Segoe UI Symbol";

/** A box that can be ticked in Word, too. */
function tickBox(on: boolean, id: number): string {
  const state = (name: string, code: string) => el(name, { "w14:val": code, "w14:font": BOX });
  const control = el("w14:checkbox", null, el("w14:checked", { "w14:val": on ? 1 : 0 }) + state("w14:checkedState", "2611") + state("w14:uncheckedState", "2610"));
  const sign = el("w:r", null, el("w:rPr", null, el("w:rFonts", { "w:ascii": BOX, "w:hAnsi": BOX, "w:eastAsia": BOX, "w:cs": BOX })) + el("w:t", null, on ? "☑" : "☐"));
  return el("w:sdt", null, el("w:sdtPr", null, val("w:id", id) + control) + el("w:sdtContent", null, sign));
}

const QUOTE_IN = 240;
const CALLOUT_IN = 420;
const TOGGLE_IN = 300;
const CELL_PAD = 160;

export function blocksOf(list: readonly Block[], place: Place, office: Office): string {
  return list.map((block) => blockOf(block, place, office)).join("");
}

export function blockOf(block: Block, place: Place, office: Office): string {
  const room = { width: place.width, height: office.height };
  const line = (nodes: readonly Inline[], look: Look = place.look) => runsOf(nodes, look, office, room);
  const say = (text: string, look: Look = place.look) => run(text, look, office.lang);
  const plain = (nodes: readonly Inline[]) => paragraph({ style: place.style, left: place.left, words: textOf(nodes) }, line(nodes));
  /** Words that go to a thing, or only its words when it is not in the file. */
  const link = (target: Parameters<typeof linked>[0], words: string) => linked(target, () => say(words, { ...place.look, link: true }), office) ?? say(words);

  switch (block.type) {
    case "paragraph":
      return plain(block.children);
    case "heading":
      return paragraph({ style: office.headingStyle(block.level), left: place.left, words: block.text }, named(office.headingName(block.id), line(block.children, {}), office));
    case "list":
      return listOf(block, place, office);
    case "quote": {
      if (block.children.every((child) => child.type === "paragraph")) return blocksOf(block.children, { ...place, style: "Quote", left: place.left + QUOTE_IN }, office);
      const inner = { ...place, left: 0, depth: 0, width: place.width - QUOTE_IN };
      const edge = el("w:tcBorders", null, el("w:left", { "w:val": "single", "w:sz": 18, "w:space": 0, "w:color": INK }));
      return tableOf([place.width], place.left, [[cellOf(place.width, closed(blocksOf(block.children, inner, office)), { more: edge, pad: [0, 0, 0, QUOTE_IN - 40] })]]) + GAP;
    }
    case "callout": {
      const width = place.width - CELL_PAD * 2;
      const strong = { ...place.look, strong: true };
      const title = block.title.length > 0 ? line(block.title, strong) : say(block.callout.label, strong);
      const words = textOf(block.title);
      const head = paragraph({ keep: block.children.length > 0, left: CALLOUT_IN, hanging: CALLOUT_IN, style: "TableCell", words }, `${say(block.callout.icon)}${el("w:r", null, "<w:tab/>")}${title}`);
      const inner: Place = { left: CALLOUT_IN, width: width - CALLOUT_IN, depth: 0, style: "TableCell", look: place.look };
      return tableOf([place.width], place.left, [[cellOf(place.width, closed(head + blocksOf(block.children, inner, office)), { fill: TONE[block.callout.tone], pad: [130, CELL_PAD, 90, CELL_PAD] })]]) + GAP;
    }
    case "toggle": {
      const summary = paragraph({ style: place.style, left: place.left, keep: block.children.length > 0, words: textOf(block.summary) }, line(block.summary, { ...place.look, strong: true }));
      return summary + blocksOf(block.children, { ...place, left: place.left + TOGGLE_IN, width: place.width - TOGGLE_IN }, office);
    }
    case "columns": {
      const between = 280;
      const widths = gridOf(block.columns.map((_, i) => block.widths[i] ?? 100 / block.columns.length), place.width);
      const cells = block.columns.map((column, i) => {
        const pad = i < block.columns.length - 1 ? between : 0;
        return cellOf(widths[i]!, closed(blocksOf(column, { ...place, left: 0, depth: 0, width: widths[i]! - pad }, office)), { pad: [0, pad, 0, 0] });
      });
      return cells.length > 0 ? tableOf(widths, place.left, [cells]) + GAP : "";
    }
    case "code":
    case "raw":
      return paragraph({ style: "Code", left: place.left ? place.left + 140 : 0 }, run(block.text));
    case "math": {
      const formula = office.math(block.tex, true);
      if (!formula) return paragraph({ style: "Code", left: place.left ? place.left + 140 : 0 }, run(block.tex));
      return paragraph({ style: place.style, left: place.left }, formula);
    }
    case "rule":
      return paragraph({ style: "Divider", left: place.left }, "");
    case "table":
      return gridTable(block, place, office);
    case "page":
    case "embed":
      return paragraph({ style: place.style, left: place.left, words: block.label }, link(block.target, block.label));
    case "bookmark":
      return paragraph({ style: place.style, left: place.left }, link({ to: "web", href: block.href }, block.title) + (block.site && block.site !== block.title ? say(`  ${block.site}`, { ...place.look, muted: true }) : ""));
    case "figure": {
      const words = block.alt || block.caption;
      const { picture } = block;
      const drawn = picture.from === "vault" ? office.media.drawing(picture.path, words, block.scale, room, office.links) : null;
      const caption = block.caption && (drawn || block.alt) ? paragraph({ style: "Caption", left: place.left, words: block.caption }, say(block.caption, {})) : "";
      if (drawn) return paragraph({ style: "Figure", left: place.left, keep: caption !== "" }, drawn) + caption;
      const said = words || "Picture";
      return paragraph({ style: place.style, left: place.left, words: said }, picture.from === "web" ? link({ to: "web", href: picture.href }, said) : say(said)) + (block.caption !== said ? caption : "");
    }
  }
}

/** `inside` with a bookmark round it, so that links can go there. */
export function named(name: string | null, inside: string, office: Pick<Office, "id">): string {
  if (!name) return inside;
  const id = office.id();
  return el("w:bookmarkStart", { "w:id": id, "w:name": name }) + inside + el("w:bookmarkEnd", { "w:id": id });
}

/** What a cell holds, with the paragraph Word wants at its end. */
const closed = (inside: string): string => (inside.endsWith("</w:p>") || inside.endsWith("<w:p/>") ? inside : inside + GAP);

function listOf(block: Extract<Block, { type: "list" }>, place: Place, office: Office): string {
  const level = Math.min(place.depth, LAST_LEVEL);
  const id = block.ordered ? office.numbering.numbered(block.start) : office.numbering.points;
  // A number of three digits needs more room than a point.
  const hanging = block.ordered && block.start + block.items.length > 100 ? STEP + 160 : STEP;
  const left = place.left + hanging;
  const inner: Place = { ...place, left, width: place.width - hanging, depth: place.depth + 1, style: place.style ?? (block.loose ? "Normal" : "ListParagraph") };
  const item = ({ checked, children }: Item): string => {
    const [first, ...rest] = children;
    const own = first?.type === "paragraph" || first?.type === "heading" ? first : null;
    const words = own ? runsOf(own.children, own.type === "heading" ? {} : place.look, office, { width: inner.width, height: office.height }) : "";
    const style = own?.type === "heading" ? office.headingStyle(own.level) : inner.style;
    const about: Paragraph = { style, left, hanging, words: own ? textOf(own.children) : "" };
    const name = own?.type === "heading" ? office.headingName(own.id) : null;
    const line =
      checked === undefined
        ? paragraph({ ...about, list: { id, level } }, named(name, words, office))
        : paragraph(about, tickBox(checked, office.id()) + el("w:r", null, "<w:tab/>") + named(name, words, office));
    return line + blocksOf(own ? rest : children, inner, office);
  };
  return block.items.map(item).join("");
}

function gridTable(block: Extract<Block, { type: "table" }>, place: Place, office: Office): string {
  const rows = [block.head, ...block.rows];
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const size = tableSize(columns);
  const widths = tableWidths(rows.map((row) => row.map(textOf)), columns, place.width, size ?? 10.5);
  const look = size ? { ...place.look, size } : place.look;
  const cells = (row: Inline[][], head: boolean) =>
    widths.map((width, i) => {
      const words = row[i] ?? [];
      const inside = runsOf(words, head ? { ...look, strong: true } : look, office, { width: width - 220, height: office.height });
      return cellOf(width, paragraph({ style: "TableText", align: block.align[i], words: textOf(words) }, inside), {});
    });
  const right = hasRight(textOf(block.head.flat())) && fromRight(textOf(block.head.flat()));
  return tableOf(widths, place.left, rows.map((row, i) => cells(row, i === 0)), { style: "PageTable", head: true, right }) + GAP;
}

/** The page's properties, small and quiet: their names, and what they are. */
export function factsTable(facts: readonly { name: string; text: string }[], width: number, office: Office): string {
  const widths = gridOf([24, 76], width);
  const cell = (text: string, i: number) => cellOf(widths[i]!, paragraph({ style: "Facts", words: text }, run(text, i === 0 ? {} : { color: INK }, office.lang)), { pad: [30, 120, 30, 0] });
  return tableOf(widths, 0, facts.map((fact) => [cell(fact.name, 0), cell(fact.text, 1)])) + paragraph({ style: "Divider" }, "");
}

/** The front of a file of several pages: what is in it, filled in already, as a field Word can bring up to date. */
export function contentsOf(entries: readonly { level: number; text: string; name: string }[], deepest: number, office: Pick<Office, "id">): string {
  const field = (kind: string) => el("w:r", null, el("w:fldChar", { "w:fldCharType": kind }));
  const begin = field("begin") + el("w:r", null, el("w:instrText", { "xml:space": "preserve" }, esc(` TOC \\o "1-${deepest}" \\h \\z \\u `))) + field("separate");
  const lines = entries.map((entry, i) => paragraph({ style: `TOC${entry.level}`, words: entry.text }, (i === 0 ? begin : "") + el("w:hyperlink", { "w:anchor": entry.name, "w:history": 1 }, run(entry.text))));
  const about = el("w:sdtPr", null, val("w:id", office.id()) + el("w:docPartObj", null, val("w:docPartGallery", "Table of Contents") + "<w:docPartUnique/>"));
  return el("w:sdt", null, about + el("w:sdtContent", null, paragraph({ style: "TOCHeading" }, run("Contents")) + lines.join("") + paragraph({}, field("end"))));
}

