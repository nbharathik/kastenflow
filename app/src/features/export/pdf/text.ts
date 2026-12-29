// Reads the words of a page as the browser set them: where each stands, to a hundredth of a pixel, and in which font.

import type { Paint, PdfDocument, PdfPage, TextFont } from "@kasten-slides/react/export-kit";

import type { Fonts } from "./fonts";
import { drawnText, type DrawnText } from "./pictures";

export interface Look {
  /** What tells this look from others, but for the colour. */
  key: string;
  font: string;
  size: number;
  chain: TextFont[];
  spacing: number;
  paint: Paint;
  colour: string;
  /** From the top of a word's box to its line. */
  rise: number;
  /** How high a word's box is. */
  tall: number;
}

export interface Underline {
  through: boolean;
  paint: Paint;
  offset: number | null;
  size: number;
}

/** A run of text on one line. */
export interface Line {
  top: number;
  bottom: number;
  left: number;
  right: number;
  baseline: number;
  draw(page: PdfPage, dy: number): void;
}

interface Cluster {
  text: string;
  at: number;
  length: number;
  font: TextFont | null;
}

/** Signs that shape what stands beside them: such text is taken apart by what a person sees as one character. */
const JOINED = /\p{M}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d/u;
const UNSEEN = /^(?:[\p{Cf}\u2028\u2029]|\ufe0e)+$/u;
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

interface Run {
  font: TextFont;
  top: number;
  pieces: { text: string; x: number }[];
}

export class Words {
  /** Where the letters of a word stand from its start, for words whose letters are moved together. */
  private spaced = new Map<string, readonly number[] | null>();
  private drawings = new Map<string, Promise<DrawnText | null>>();
  private range: Range;

  constructor(
    private readonly pdf: PdfDocument,
    private readonly page: Document,
    private readonly fonts: Fonts,
  ) {
    this.range = page.createRange();
  }

  /** Settles when everything that had to be drawn is in the file. */
  async ready(): Promise<void> {
    await Promise.all(this.drawings.values());
  }

  private rects(node: Text, from: number, to: number): DOMRect[] {
    this.range.setStart(node, from);
    this.range.setEnd(node, to);
    return Array.from(this.range.getClientRects()).filter((r) => r.width > 0.001);
  }

  private clusters(word: string, look: Look): Cluster[] {
    const out: Cluster[] = [];
    const add = (text: string, at: number) => {
      if (UNSEEN.test(text)) return;
      const whole = text.normalize("NFC").replace(/\ufe0e/g, "");
      const single = whole.length === (whole.codePointAt(0)! > 0xffff ? 2 : 1);
      out.push({ text: single ? whole : text, at, length: text.length, font: single ? this.fonts.pick(look.chain, whole) : null });
    };
    if (JOINED.test(word) && segmenter) for (const { segment, index } of segmenter.segment(word)) add(segment, index);
    else
      for (let at = 0; at < word.length; ) {
        const char = String.fromCodePoint(word.codePointAt(at)!);
        add(char, at);
        at += char.length;
      }
    return out;
  }

  /** The offsets of a word's letters where they are not simply one after another; null where they are. */
  private offsets(node: Text, from: number, word: string, clusters: readonly Cluster[], look: Look, box: DOMRect): readonly number[] | null {
    const key = `${look.key}|${word}`;
    let known = this.spaced.get(key);
    if (known === undefined) {
      const plain = clusters.reduce((sum, c) => sum + (c.font ? c.font.file.advance(c.font.file.cmap.get(c.text.codePointAt(0)!)!) / c.font.file.unitsPerEm : 0) * look.size + look.spacing, 0);
      known = Math.abs(plain - box.width) < 0.03 ? null : clusters.map((c) => (this.rects(node, from + c.at, from + c.at + c.length)[0]?.left ?? box.left) - box.left);
      this.spaced.set(key, known);
    }
    return known;
  }

  /** The text of `node`, a line at a time. */
  read(node: Text, look: Look, underlines: readonly Underline[]): Line[] {
    const lines: Line[] = [];
    let run: Run | null = null;

    const finish = () => {
      if (!run) return;
      const { font, top, pieces } = run;
      run = null;
      const baseline = top + look.rise;
      const last = pieces.at(-1)!;
      const right = last.x + font.encode(last.text.trimEnd()).width * look.size;
      this.line(lines, look, underlines, top, pieces[0]!.x, right, (page, dy) => page.text(font, look.size, baseline + dy, look.paint, pieces, look.spacing));
    };
    const put = (font: TextFont, top: number, text: string, x: number) => {
      if (run && (run.font !== font || Math.abs(run.top - top) > 0.5 || x < run.pieces.at(-1)!.x)) finish();
      run ??= { font, top, pieces: [] };
      run.pieces.push({ text, x });
    };
    const drawn = (clusters: readonly Cluster[], box: { left: number; right: number; top: number }) => {
      finish();
      const text = clusters.map((c) => c.text).join("");
      const width = box.right - box.left;
      const rtl = RTL.test(text);
      const key = `${look.font}|${look.colour}|${text}`;
      let drawing = this.drawings.get(key);
      if (!drawing) this.drawings.set(key, (drawing = drawnText(this.pdf, this.page, text, look.font, look.size, width, look.colour, rtl).catch(() => null)));
      let made: DrawnText | null = null;
      void drawing.then((value) => (made = value));
      const baseline = box.top + look.rise;
      this.line(lines, look, underlines, box.top, box.left, box.right, (page, dy) => {
        if (made) page.picture(made.picture, { x: box.left - made.side, y: baseline - made.above + dy, w: made.width, h: made.height });
        // A PDF keeps the letters of such a script as they are seen, from left to right.
        page.hiddenText([{ text: rtl ? clusters.map((c) => c.text).reverse().join("") : text, x: box.left, y: baseline - look.size * 0.85 + dy, w: width, h: look.size * 1.1 }]);
      });
    };

    const text = node.data;
    for (const { 0: word, index } of text.matchAll(/\s+|[^\s]+/g)) {
      if (/^\s/.test(word)) {
        // The space between two words on a line; one that hangs at a line's end takes no place.
        const space = run as Run | null;
        const next = index + word.length;
        if (space) {
          const after = next < text.length ? this.rects(node, next, next + (text.codePointAt(next)! > 0xffff ? 2 : 1))[0] : this.rects(node, index, index + 1)[0];
          // Kept where a line ends too, or the words on either side of it would be read as one.
          if (after) space.pieces.at(-1)!.text += " ";
        } else {
          const box = this.rects(node, index, index + word.length)[0];
          const font = box && this.fonts.pick(look.chain, " ");
          if (font && !/[\n\t]/.test(word)) put(font, box.top, " ", box.left);
        }
        continue;
      }
      const boxes = this.rects(node, index, index + word.length);
      if (boxes.length === 0) continue;
      const clusters = this.clusters(word, look);
      if (clusters.length === 0) {
        // A hyphen that may be is seen where the line did break at it.
        const hyphen = word === "\u00ad" ? this.fonts.pick(look.chain, "-") : null;
        if (hyphen) put(hyphen, boxes[0]!.top, "-", boxes[0]!.left);
        continue;
      }
      const font = clusters[0]!.font;
      if (boxes.length === 1 && font && clusters.every((c) => c.font === font)) {
        const box = boxes[0]!;
        const offsets = this.offsets(node, index, word, clusters, look, box);
        if (offsets) clusters.forEach((c, i) => put(font, box.top, c.text, box.left + offsets[i]!));
        else put(font, box.top, clusters.map((c) => c.text).join(""), box.left);
        continue;
      }
      let group: Cluster[] = [];
      let around = { left: 0, right: 0, top: 0 };
      const flush = () => {
        if (group.length > 0) drawn(group, around);
        group = [];
      };
      let before: DOMRect | null = null;
      for (const cluster of clusters) {
        // The first letter of a line may be given the end of the line before as well.
        const box: DOMRect | undefined = this.rects(node, index + cluster.at, index + cluster.at + cluster.length).at(-1);
        if (!box) continue;
        if (before && box.top - before.top > 0.5 && word[cluster.at - 1] === "\u00ad") {
          // The word was parted at a hyphen that is only seen there.
          const hyphen = this.fonts.pick(look.chain, "-");
          flush();
          if (hyphen) put(hyphen, before.top, "-", before.right);
        }
        before = box;
        if (cluster.font) {
          flush();
          put(cluster.font, box.top, cluster.text, box.left);
          continue;
        }
        if (group.length > 0 && Math.abs(around.top - box.top) > 0.5) flush();
        around = group.length > 0 ? { left: Math.min(around.left, box.left), right: Math.max(around.right, box.right), top: box.top } : { left: box.left, right: box.right, top: box.top };
        group.push(cluster);
      }
      flush();
    }
    finish();
    return lines;
  }

  private line(lines: Line[], look: Look, underlines: readonly Underline[], top: number, left: number, right: number, draw: Line["draw"]): void {
    const baseline = top + look.rise;
    const under = underlines.map((u) => {
      const weight = Math.max(0.75, u.size / 16);
      const y = u.through ? baseline - u.size * 0.3 : baseline + (u.offset ?? u.size * 0.1) + weight / 2;
      return { y, weight, paint: u.paint };
    });
    lines.push({
      top,
      bottom: top + look.tall,
      left,
      right,
      baseline,
      draw: (page, dy) => {
        for (const { y, weight, paint } of under) page.box({ x: left, y: y - weight / 2 + dy, w: right - left, h: weight }, paint);
        draw(page, dy);
      },
    });
  }
}
