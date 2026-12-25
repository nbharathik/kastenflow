// The footnotes of all pages as Word's own. Word counts them through the file by the order of their marks.

import type { Footnote } from "@kastenflow/web-viewer/render";

import { blocksOf, named, paragraph, type Office } from "./blocks";
import { Links } from "./parts";
import { run, runsOf } from "./runs";
import { textOf } from "./text";
import { el, textPart, val } from "./xml";

export class Footnotes {
  readonly links = new Links();
  private readonly written: string[] = [];

  /** The marks of one page. `office` is how the page itself is written; `width` how wide a note is. */
  page(notes: readonly Footnote[], office: () => Office, width: number): { mark(n: number): string; rest(): Footnote[] } {
    const byNumber = new Map(notes.map((note) => [note.n, note]));
    const ids = new Map<number, number>();
    const mark = (n: number): string => {
      const note = byNumber.get(n);
      if (!note) return run(String(n), { sup: true });
      const known = ids.get(n);
      if (known !== undefined) return again(known);
      const id = this.written.length + 1;
      ids.set(n, id);
      // The place is taken first: a note is written after its mark is counted.
      this.written.push("");
      this.written[id - 1] = this.write(id, note, office(), width);
      return named(`_note${id}`, el("w:r", null, el("w:rPr", null, val("w:rStyle", "FootnoteReference")) + el("w:footnoteReference", { "w:id": id })), office());
    };
    return { mark, rest: () => notes.filter((note) => !ids.has(note.n)) };
  }

  private write(id: number, note: Footnote, page: Office, width: number): string {
    // Word allows no note in a note, and a comment stands on the page only.
    const office: Office = { ...page, links: this.links, marks: new Map(), note: (n) => run(String(n), { sup: true }) };
    const own = el("w:r", null, `${el("w:rPr", null, val("w:rStyle", "FootnoteReference"))}<w:footnoteRef/>`) + run(" ");
    const [first, ...rest] = note.children;
    const lead = first?.type === "paragraph" ? first : null;
    const line = paragraph({ style: "FootnoteText", words: lead ? textOf(lead.children) : "" }, own + (lead ? runsOf(lead.children, {}, office, { width, height: office.height }) : ""));
    return el("w:footnote", { "w:id": id }, line + blocksOf(lead ? rest : note.children, { left: 0, width, depth: 0, style: "FootnoteText", look: {} }, office));
  }

  xml(): string {
    const line = (id: number, type: string, mark: string) => el("w:footnote", { "w:type": type, "w:id": id }, el("w:p", null, el("w:pPr", null, el("w:spacing", { "w:after": 0, "w:line": 240, "w:lineRule": "auto" })) + el("w:r", null, mark)));
    return textPart("w:footnotes", line(-1, "separator", "<w:separator/>") + line(0, "continuationSeparator", "<w:continuationSeparator/>") + this.written.join(""));
  }
}

/** The second mark of the same note: Word has one mark a note, and a field that repeats its number. */
const again = (id: number): string => el("w:fldSimple", { "w:instr": ` NOTEREF _note${id} \\f \\h ` }, run(String(id), { sup: true }));
