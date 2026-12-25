// Two versions of some blocks compared as the page has them, block in block
// down to the words, and what is found said as decorations: words that are on
// the page are marked, words and blocks that are not stand beside them.

import { Fragment, type Slice, type Mark, type Node } from "@milkdown/kit/prose/model";
import { TextSelection } from "@milkdown/kit/prose/state";
import { Decoration, type EditorView } from "@milkdown/kit/prose/view";

import { SPELLING, outline } from "../pages/editor/content";
import { isBlankNode } from "../pages/editor/milkdown-codec";
import { codeChanges, type StillDrawing } from "./draw-dom";
import { kindOf, markNote, noteOf } from "./draw-notes";
import type { DrawnSpec } from "./draw-plugin";
import { pairUp, sameNodes, wordsOf, type Same } from "./pairs";
import { isList } from "./places";
import { likeness, wordDiff, type WordRun } from "./words";

/** A block of the page, or of the other version. */
export interface Part {
  node: Node;
  /** Where it stands in the page; of the other version, nothing is said. */
  pos: number;
  list: Node | null;
}

/** Text with less than this in common is drawn as one text for another, not word by word. */
const REWRITTEN = 0.25;
/** Stands for what is no text in a line (a page link, a formula): one letter for each that differs. */
const FIRST_SIGN = 0xe000;

const samePart: Same<Part> = { key: ({ node }) => outline(node), alike: (a, b) => sameNodes.alike(a.node, b.node) };

function childrenOf(node: Node, pos: number): Part[] {
  const parts: Part[] = [];
  node.forEach((child, offset) => void parts.push({ node: child, pos: pos + 1 + offset, list: isList(node) ? node : null }));
  return parts;
}

/** The first line of text in a block, for what is said at its end. */
function lineIn(node: Node, pos: number): number | null {
  if (node.isTextblock) return node.type.spec.code ? null : pos + 1 + node.content.size;
  let found: number | null = null;
  node.descendants((child, offset) => {
    if (found === null && child.isTextblock && !child.type.spec.code) found = pos + 1 + offset + 1 + child.content.size;
    return found === null;
  });
  return found;
}

/** The one line of text a block is, however it is wrapped: an item or a quote that holds a single paragraph. */
function onlyLine({ node, pos }: Part): { node: Node; pos: number } | null {
  if (node.isTextblock) return node.type.spec.code ? null : { node, pos };
  return node.childCount === 1 && ["list_item", "blockquote"].includes(node.type.name) ? onlyLine({ node: node.child(0), pos: pos + 1, list: null }) : null;
}

export class Comparison {
  readonly found: Decoration[] = [];
  /** The change that is being drawn. */
  change = "";
  private readonly kind: "added" | "removed";
  private readonly otherKind: "added" | "removed";
  private order = 0;

  constructor(
    private readonly shows: "before" | "after",
    private readonly still: StillDrawing,
  ) {
    this.kind = shows === "after" ? "added" : "removed";
    this.otherKind = shows === "after" ? "removed" : "added";
  }

  /** `here` stands on the page and `other` in the other version; `at` is the place for what is not here. With `each`, every
   * difference is said to be of the change that names. */
  run(here: readonly Part[], other: readonly Part[], at: number, each?: () => string): void {
    let end = here[0]?.pos ?? at;
    for (const [mine, theirs] of pairUp(here, other, samePart, this.shows === "before")) {
      if (!mine || !theirs || outline(mine.node) !== outline(theirs.node) || mine.list?.type !== theirs.list?.type) {
        if (each) this.change = each();
        if (mine && theirs) this.compare(mine, theirs);
        else if (mine) this.whole(mine);
        else this.gone(theirs!, end);
      }
      if (mine) end = mine.pos + mine.node.nodeSize;
    }
  }

  /** A block that is on the page and not in the other version. */
  whole({ node, pos }: Part): void {
    this.block(node, pos, `is-${this.kind}`);
  }

  /** A block that only the other version has, drawn at `pos`. */
  gone({ node, list }: Part, pos: number): void {
    const { otherKind, still } = this;
    this.widget(pos, () => {
      const wrap = document.createElement(otherKind === "added" ? "ins" : "del");
      wrap.className = `changes-block changes-other is-${otherKind}`;
      wrap.append(still(Fragment.from(list ? list.type.create(list.attrs, node) : node)));
      return wrap;
    });
  }

  /** A block that went elsewhere, or came from there. */
  moved({ node, pos }: Part): void {
    this.block(node, pos, "is-moved");
    this.note(node, pos, "Moved");
  }

  /** The place a block moves to, in the version where it is not there yet. */
  movesTo(pos: number): void {
    this.widget(pos, () => noteElement("div", "changes-block changes-here is-moved", "Moves here"));
  }

  /** A block that says the same, written another way in the file. */
  spelled({ node, pos }: Part): void {
    this.block(node, pos, "is-changed");
    this.note(node, pos, "Only its Markdown");
  }

  /** A change to something the page does not show, such as the address its links refer to. */
  unseen(pos: number): void {
    this.widget(pos, () => noteElement("div", "changes-block changes-here is-changed", "The address of a link"));
  }

  /** The two are one block with something else in it. Only the outermost gets the bar of a changed block. */
  private compare(here: Part, other: Part, outermost = true): void {
    const [was, now] = this.shows === "after" ? [other, here] : [here, other];
    const lists = isList(here.node) && isList(other.node);
    if (here.node.type !== other.node.type && !lists) {
      const [mine, theirs] = [onlyLine(here), onlyLine(other)];
      if (!mine || !theirs || likeness(wordsOf(mine.node), wordsOf(theirs.node)) < REWRITTEN) return this.replaced(here, other);
      if (outermost) this.block(here.node, here.pos, "is-changed");
      this.line(mine.node, mine.pos, theirs.node);
      return this.note(here.node, here.pos, this.turned(kindOf(now.node, now.list)));
    }
    const { node, pos } = here;
    if (node.type.name === "math_block" || (node.isLeaf && node.type.name !== "image-block")) return this.replaced(here, other);
    if (outermost) this.block(node, pos, "is-changed");
    const note = noteOf(was.node, now.node, { was: was.list, now: now.list }, (into) => this.turned(into));
    let said: string | null = null;
    if (node.type.spec.code) this.code(node, pos, other.node);
    else if (node.isTextblock) said = this.line(node, pos, other.node);
    else if (node.type.name === "table") this.table(node, pos, other.node);
    else this.children(node, pos, other.node);
    if (note ?? said) this.note(node, pos, (note ?? said)!);
  }

  private turned(into: string): string {
    return `${this.shows === "after" ? "Now" : "Becomes"} ${into}`;
  }

  private replaced(here: Part, other: Part): void {
    const end = here.pos + here.node.nodeSize;
    this.gone(other, this.shows === "after" ? here.pos : end);
    this.whole(here);
  }

  /** The blocks in a block. */
  private children(node: Node, pos: number, other: Node): void {
    const mine = childrenOf(node, pos).filter((part) => !isBlankNode(part.node));
    const theirs = childrenOf(other, 0).filter((part) => !isBlankNode(part.node));
    // Columns beside each other are the first, the second and so on, whatever is in them.
    const pairs = node.type.name === "columns" && mine.length === theirs.length ? mine.map((part, i) => [part, theirs[i]!] as const) : pairUp(mine, theirs, samePart, this.shows === "before");
    let end = mine[0]?.pos ?? pos + 1;
    for (const [a, b] of pairs) {
      if (!a) this.gone(b!, end);
      else if (!b) this.whole(a);
      else if (outline(a.node) !== outline(b.node)) this.compare(a, b, false);
      if (a) end = a.pos + a.node.nodeSize;
    }
  }

  /** Cell by cell: columns are told apart first, so that a new one does not make every row new. */
  private table(node: Node, pos: number, other: Node): void {
    const [mine, theirs] = [childrenOf(node, pos), childrenOf(other, 0)];
    const columnsOf = (rows: readonly Part[]) => Array.from({ length: Math.max(0, ...rows.map((row) => row.node.childCount)) }, (_, i) => ({ i, cells: rows.map((row) => row.node.maybeChild(i)).map((cell) => (cell ? wordsOf(cell) : "")) }));
    const [here, there] = [columnsOf(mine), columnsOf(theirs)];
    type Column = (typeof here)[number];
    const sameColumn: Same<Column> = { key: ({ cells }) => cells.join("\u0000"), alike: (a, b) => (a.cells[0] !== "" && a.cells[0] === b.cells[0] ? 1 : likeness(a.cells.join(" "), b.cells.join(" "))) };
    const first = this.shows === "before";
    const columns = here.length === there.length && here.every((column, i) => column.cells[0] === there[i]!.cells[0]) ? here.map((column, i) => [column, there[i]!] as const) : pairUp(here, there, sameColumn, first);
    const both = columns.filter(([a, b]) => a && b).map(([a, b]) => [a!.i, b!.i] as const);
    const cellsIn = (row: Part, of: 0 | 1) => both.map((pair) => row.node.maybeChild(pair[of])).map((cell) => (cell ? outline(cell) : ""));
    const wordsIn = (row: Part, of: 0 | 1) => both.map((pair) => row.node.maybeChild(pair[of])).map((cell) => (cell ? wordsOf(cell) : "")).join(" ");
    const theirRows = new Set(theirs);
    const of = (row: Part) => (theirRows.has(row) ? 1 : 0);
    const rows = pairUp(mine.slice(1), theirs.slice(1), { key: (row) => cellsIn(row, of(row)).join("\u0000"), alike: (a, b) => likeness(wordsIn(a, 0), wordsIn(b, 1)) }, first);
    let end = pos + 1 + (mine[0]?.node.nodeSize ?? 0);
    if (mine[0] && theirs[0]) rows.unshift([mine[0], theirs[0]]);
    for (const [a, b] of rows) {
      if (a && b) this.row(a, b.node, columns);
      else if (a) this.whole(a);
      else this.goneRow(b!.node, end, columns);
      if (a) end = a.pos + a.node.nodeSize;
    }
    // The table's own handles count the rows drawn in it, which are not all rows of the page's table.
    if (rows.some(([a]) => !a) || columns.some(([a]) => !a)) this.found.push(Decoration.node(pos, pos + node.nodeSize, { class: "has-other-cells" }, { change: this.change }));
  }

  private row(here: Part, other: Node, columns: Columns): void {
    const cells = childrenOf(here.node, here.pos);
    let end = here.pos + 1;
    for (const [a, b] of columns) {
      const [cell, was] = [a && cells[a.i], b && other.maybeChild(b.i)];
      if (cell && !b) this.whole(cell);
      else if (cell && was && outline(cell.node) !== outline(was)) this.compare(cell, { node: was, pos: 0, list: null }, false);
      else if (!a && was) this.cell(was, end);
      if (cell) end = cell.pos + cell.node.nodeSize;
    }
  }

  private cell(cell: Node, pos: number): void {
    const { otherKind } = this;
    this.widget(pos, () => this.cellElement(cell, `changes-block changes-other is-${otherKind}`));
  }

  /** A row that is not here, with its cells where the page has their columns. */
  private goneRow(row: Node, pos: number, columns: Columns): void {
    const { otherKind } = this;
    this.widget(pos, () => {
      const line = document.createElement("tr");
      line.className = `changes-block changes-other is-${otherKind}`;
      for (const [, b] of columns) {
        const cell = b && row.maybeChild(b.i);
        line.append(cell ? this.cellElement(cell, "") : document.createElement("td"));
      }
      return line;
    });
  }

  private cellElement(cell: Node, className: string): HTMLElement {
    const dom = document.createElement(cell.type.name === "table_header" ? "th" : "td");
    dom.className = className;
    if (cell.attrs.alignment) dom.style.textAlign = String(cell.attrs.alignment);
    const words = document.createElement(this.otherKind === "added" ? "ins" : "del");
    words.append(this.still(cell.content));
    dom.append(words);
    return dom;
  }

  /** Code is an editor of its own on the page: a still copy with the changed words stands in its place. */
  private code(node: Node, pos: number, other: Node): void {
    const [before, after] = this.shows === "after" ? [other, node] : [node, other];
    if (before.textContent === after.textContent) return;
    this.widget(pos, (view, at) => {
      const dom = codeChanges(before.textContent, after.textContent);
      dom.classList.add("changes-block", "is-changed");
      // Where the page can be written in, a press gives the code itself back (draw.css).
      dom.addEventListener("mousedown", (event) => {
        const where = at();
        if (!view.editable || where === undefined || event.button !== 0) return;
        event.preventDefault();
        view.focus();
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, where + 1)));
      });
      return dom;
    });
    this.found.push(Decoration.node(pos, pos + node.nodeSize, { class: "has-code-changes" }, { change: this.change }));
  }

  /** The words of one line of text. Answers what is to be said when only their formatting changed. */
  private line(node: Node, pos: number, other: Node): string | null {
    const signs = new Map<string, string>();
    const [mine, theirs] = [flat(node, signs), flat(other, signs)];
    const after = this.shows === "after";
    const [was, now] = after ? [theirs, mine] : [mine, theirs];
    const rewritten = was.text !== "" && now.text !== "" && likeness(was.text, now.text) < REWRITTEN;
    const runs: WordRun[] = rewritten
      ? [
          { kind: "removed", text: was.text, before: 0, after: 0 },
          { kind: "added", text: now.text, before: was.text.length, after: 0 },
        ]
      : wordDiff(was.text, now.text);
    let said: string | null = null;
    for (const { kind, text, before, after: at } of runs) {
      const [own, their] = after ? [at, before] : [before, at];
      if (kind === "same") said = this.formatting(mine, theirs, own, their, text.length, pos) ?? said;
      else if (kind === this.kind) this.found.push(Decoration.inline(pos + 1 + mine.at[own]!, pos + 1 + mine.at[own + text.length]!, { nodeName: kind === "added" ? "ins" : "del", class: `change-words is-${kind}` }, { change: this.change }));
      else this.words(other.slice(theirs.at[their]!, theirs.at[their + text.length]!), pos + 1 + mine.at[own]!);
    }
    return runs.every(({ kind }) => kind === "same") ? said : null;
  }

  private words(slice: Slice, pos: number): void {
    const { otherKind, still } = this;
    this.widget(pos, () => {
      const dom = document.createElement(otherKind === "added" ? "ins" : "del");
      dom.className = `change-words changes-other is-${otherKind}`;
      dom.append(still(slice.content));
      return dom;
    });
  }

  /** Marks the words that are the same but look otherwise. */
  private formatting(mine: Flat, theirs: Flat, own: number, their: number, length: number, pos: number): string | null {
    let said: string | null = null;
    let from = -1;
    const end = (at: number) => {
      if (from >= 0) this.found.push(Decoration.inline(pos + 1 + mine.at[from]!, pos + 1 + mine.at[at]!, { class: "change-look" }, { change: this.change }));
      from = -1;
    };
    for (let i = 0; i < length; i++) {
      const [a, b] = [mine.marks[own + i]!, theirs.marks[their + i]!];
      const note = a === b ? null : this.shows === "after" ? markNote(b, a) : markNote(a, b);
      if (note === null) end(own + i);
      else {
        said = said && said !== note ? "Formatting" : note;
        if (from < 0) from = own + i;
      }
    }
    end(own + length);
    return said;
  }

  /** Something short said at the end of the first line of a block, or under one that has no text. */
  private note(node: Node, pos: number, text: string): void {
    const line = lineIn(node, pos);
    this.widget(line ?? pos + node.nodeSize, () => noteElement(line === null ? "div" : "span", "changes-note", text), 1);
  }

  private block(node: Node, pos: number, how: string): void {
    this.found.push(Decoration.node(pos, pos + node.nodeSize, { class: `changes-block ${how}`, "data-change": this.change }, { change: this.change, block: true } satisfies DrawnSpec));
  }

  private widget(pos: number, make: (view: EditorView, at: () => number | undefined) => HTMLElement, side = -1): void {
    const { change } = this;
    // Widgets at one place stand in the order they were found.
    const spec = { change, side: side + this.order++ * 1e-6, marks: [], ignoreSelection: true, stopEvent: () => true };
    const toDom = (view: EditorView, at: () => number | undefined) => {
      const dom = make(view, at);
      dom.dataset.change = change;
      dom.contentEditable = "false";
      return dom;
    };
    this.found.push(Decoration.widget(pos, toDom, spec));
  }
}

type Columns = readonly (readonly [{ i: number } | null, { i: number } | null])[];

function noteElement(tag: "div" | "span", className: string, text: string): HTMLElement {
  const dom = document.createElement(tag);
  dom.className = className;
  dom.textContent = text;
  return dom;
}

/** A line of text as plain letters: where each stands in it, and how it looks. */
interface Flat {
  text: string;
  at: number[];
  marks: (readonly Mark[])[];
}

function flat(line: Node, signs: Map<string, string>): Flat {
  const out: Flat = { text: "", at: [], marks: [] };
  line.forEach((child, offset) => {
    const text = child.isText ? child.text! : child.type.name === "hardbreak" ? "\n" : signOf(child, signs);
    for (let i = 0; i < text.length; i++) {
      out.at.push(offset + i);
      out.marks.push(child.marks);
    }
    out.text += text;
  });
  out.at.push(line.content.size);
  return out;
}

function signOf(node: Node, signs: Map<string, string>): string {
  const key = node.type.name + JSON.stringify(Object.entries(node.attrs).filter(([name]) => !SPELLING.has(name)));
  if (!signs.has(key)) signs.set(key, String.fromCharCode(FIRST_SIGN + (signs.size % 0x1000)));
  return signs.get(key)!;
}
