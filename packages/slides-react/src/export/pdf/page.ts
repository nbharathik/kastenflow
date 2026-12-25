// One page of a PDF. Places are given from the top left corner, downwards, in the page's own units (points, unless `scale` says how many
// points one is), so that what a browser measured can be handed over as it is.

import { latin } from "./bytes.ts";
import type { PdfDocument, PdfPicture } from "./document.ts";
import { num, textString } from "./objects.ts";
import type { Tag } from "./structure.ts";
import { TextFont, type PageFont } from "./text-font.ts";

/** Red, green, blue and how solid it is, each 0 to 1. */
export type Paint = readonly [r: number, g: number, b: number, a: number];
export type Corners = readonly [topLeft: number, topRight: number, bottomRight: number, bottomLeft: number];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A word that is read but not seen, and the box it fills. */
export interface HiddenWord extends Box {
  text: string;
}

export type LinkTo = { url: string } | { page: PdfPage; y: number };

/** How far a curve's handles reach to draw a quarter of a circle. */
const ROUND = 0.5523;

/** The operators of a rectangle, its corners rounded. */
export function boxPath({ x, y, w, h }: Box, corners?: Corners): string {
  const n = num;
  if (!corners || corners.every((r) => r <= 0)) return `${n(x)} ${n(y)} ${n(w)} ${n(h)} re`;
  const most = Math.min(w, h) / 2;
  const [a, b, c, d] = corners.map((r) => Math.min(Math.max(r, 0), most)) as [number, number, number, number];
  const [k, r, t] = [1 - ROUND, x + w, y + h];
  return [
    `${n(x + a)} ${n(y)} m ${n(r - b)} ${n(y)} l`,
    b ? `${n(r - b * k)} ${n(y)} ${n(r)} ${n(y + b * k)} ${n(r)} ${n(y + b)} c` : "",
    `${n(r)} ${n(t - c)} l`,
    c ? `${n(r)} ${n(t - c * k)} ${n(r - c * k)} ${n(t)} ${n(r - c)} ${n(t)} c` : "",
    `${n(x + d)} ${n(t)} l`,
    d ? `${n(x + d * k)} ${n(t)} ${n(x)} ${n(t - d * k)} ${n(x)} ${n(t - d)} c` : "",
    `${n(x)} ${n(y + a)} l`,
    a ? `${n(x)} ${n(y + a * k)} ${n(x + a * k)} ${n(y)} ${n(x + a)} ${n(y)} c` : "",
    "h",
  ]
    .filter(Boolean)
    .join(" ");
}

const colour = (paint: Paint) => `${num(paint[0])} ${num(paint[1])} ${num(paint[2])}`;

export class PdfPage {
  readonly id: number;
  /** The tags of its marked pieces, by their number. */
  readonly marks: Tag[] = [];
  readonly links: { box: Box; to: LinkTo; words: string; tag: Tag | null }[] = [];
  private ops: string[] = [];
  private resources = { Font: new Map<string, number>(), XObject: new Map<string, number>(), ExtGState: new Map<string, number>() };
  private content = 0;
  private font = "";
  private fill = "";
  private alpha = 1;
  private kept: [string, string, number][] = [];

  constructor(
    private readonly pdf: PdfDocument,
    readonly width: number,
    readonly height: number,
    readonly scale: number,
  ) {
    this.id = pdf.objects.reserve();
  }

  private use(kind: keyof PdfPage["resources"], prefix: string, id: number): string {
    const name = `${prefix}${id}`;
    this.resources[kind].set(name, id);
    return `/${name}`;
  }

  private setFill(paint: Paint): void {
    const now = `${colour(paint)} rg`;
    if (now !== this.fill) this.ops.push((this.fill = now));
    this.setAlpha(paint[3]);
  }

  private setAlpha(alpha: number): void {
    if (alpha === this.alpha) return;
    this.alpha = alpha;
    this.ops.push(`${this.use("ExtGState", "G", this.pdf.alphaState(alpha))} gs`);
  }

  private setFont(font: PageFont, size: number): void {
    const now = `${this.use("Font", "F", font.id)} ${num(size)} Tf`;
    if (now !== this.font) this.ops.push((this.font = now));
  }

  /** What `draw` paints, kept to itself: a clip or a transform ends with it. */
  within(open: string, draw: () => void): void {
    this.kept.push([this.font, this.fill, this.alpha]);
    this.ops.push(`q ${open}`);
    draw();
    this.ops.push("Q");
    [this.font, this.fill, this.alpha] = this.kept.pop()!;
  }

  clipped(box: Box, corners: Corners | undefined, draw: () => void): void {
    this.within(`${boxPath(box, corners)} W n`, draw);
  }

  /** What `draw` paints belongs to `tag`; without one it is decoration and is not read aloud. */
  tagged(tag: Tag | null, draw: () => void): void {
    if (!this.pdf.structure) return draw();
    this.ops.push(tag ? `/${tag.type} << /MCID ${this.marks.length} >> BDC` : "/Artifact BMC");
    if (tag) {
      tag.painted({ page: this.id, mark: this.marks.length }, this.pdf.nextPiece());
      this.marks.push(tag);
    }
    draw();
    this.ops.push("EMC");
  }

  box(box: Box, paint: Paint, corners?: Corners): void {
    this.shape(boxPath(box, corners), paint);
  }

  /** Fills a path given as PDF operators. */
  shape(path: string, paint: Paint, evenOdd = false): void {
    this.setFill(paint);
    this.ops.push(`${path} ${evenOdd ? "f*" : "f"}`);
  }

  /** Draws along a path given as PDF operators. */
  line(path: string, paint: Paint, width: number, { dash = [] as number[], round = false } = {}): void {
    this.setAlpha(paint[3]);
    this.ops.push(`${colour(paint)} RG ${num(width)} w ${round ? "1 J 1 j" : "0 J 0 j"} [${dash.map((n) => num(n)).join(" ")}] 0 d ${path} S`);
  }

  /** Text on the line `y`, each piece from its own `x`. */
  text(font: TextFont, size: number, y: number, paint: Paint, pieces: readonly { text: string; x: number }[], spacing = 0): void {
    const first = pieces[0];
    if (!first || size <= 0) return;
    this.setFill(paint);
    this.setFont(font, size);
    let show = "";
    let pen = first.x;
    for (const piece of pieces) {
      const { codes, width, count } = font.encode(piece.text);
      if (!codes) continue;
      const step = ((pen - piece.x) / size) * 1000;
      if (Math.abs(step) >= 0.5) show += num(step, 1);
      show += `<${codes}>`;
      pen = piece.x + width * size + count * spacing;
    }
    if (show) this.ops.push(`BT ${spacing ? `${num(spacing)} Tc ` : ""}1 0 0 -1 ${num(first.x)} ${num(y)} Tm [${show}] TJ${spacing ? " 0 Tc" : ""} ET`);
  }

  /** Words that are found and copied but not seen, each over its own box: what a picture of text says. */
  hiddenText(words: readonly HiddenWord[]): void {
    const shown = words.filter((word) => word.text && word.w > 0 && word.h > 0);
    if (shown.length === 0) return;
    const font = this.pdf.hiddenFont();
    this.within("3 Tr", () => {
      for (const word of shown) {
        const { codes, count } = font.encode(word.text);
        this.setFont(font, word.h);
        this.ops.push(`BT ${num((word.w / (count * 0.5 * word.h)) * 100)} Tz 1 0 0 -1 ${num(word.x)} ${num(word.y + word.h * 0.8)} Tm <${codes}> Tj ET`);
      }
    });
  }

  picture(picture: PdfPicture, box: Box, alpha = 1): void {
    this.setAlpha(alpha);
    this.ops.push(`q ${num(box.w)} 0 0 ${num(-box.h)} ${num(box.x)} ${num(box.y + box.h)} cm ${this.use("XObject", "I", picture.id)} Do Q`);
  }

  /** A place that opens an address, or goes to a place in this file. `words` say where, for a screen reader. */
  link(box: Box, to: LinkTo, { words = "", tag = null as Tag | null } = {}): void {
    if (box.w > 0 && box.h > 0) this.links.push({ box, to, words, tag });
  }

  /** From the page's own units to the points of the file, which count from the bottom. */
  private corner(x: number, y: number): string {
    return `${num(x * this.scale)} ${num(this.height - y * this.scale)}`;
  }

  destination(y: number): string {
    return `[${this.id} 0 R /XYZ 0 ${num(this.height - y * this.scale)} null]`;
  }

  /** Writes what was painted and lets go of it. Links may still be added. */
  async writeContent(): Promise<void> {
    if (this.content) return;
    this.content = await this.pdf.objects.stream("", latin(`${num(this.scale, 5)} 0 0 ${num(-this.scale, 5)} 0 ${num(this.height)} cm\n${this.ops.join("\n")}`));
    this.ops = [];
  }

  async write(parent: number, tab: number, annotationTab: (tag: Tag) => number): Promise<void> {
    await this.writeContent();
    const { objects } = this.pdf;
    const annotations = this.links.map((link) => {
      const { box, to, words, tag } = link;
      const target = "url" in to ? `/A << /S /URI /URI ${uri(to.url)} >>` : `/Dest ${to.page.destination(to.y)}`;
      const id = objects.reserve();
      const place = tag && this.pdf.structure ? ` /StructParent ${annotationTab(tag)}` : "";
      if (place) tag!.kids.push({ page: this.id, annotation: id });
      return objects.put(`<< /Type /Annot /Subtype /Link /Rect [${this.corner(box.x, box.y + box.h)} ${this.corner(box.x + box.w, box.y)}] /Border [0 0 0] /F 4 ${target}${words ? ` /Contents ${textString(words)}` : ""}${place} >>`, id);
    });
    const resources = Object.entries(this.resources)
      .filter(([, names]) => names.size > 0)
      .map(([kind, names]) => `/${kind} << ${[...names].map(([name, id]) => `/${name} ${id} 0 R`).join(" ")} >>`);
    objects.put(
      `<< /Type /Page /Parent ${parent} 0 R /MediaBox [0 0 ${num(this.width)} ${num(this.height)}] /Resources << ${resources.join(" ")} >> /Contents ${this.content} 0 R${annotations.length > 0 ? ` /Annots [${annotations.map((id) => `${id} 0 R`).join(" ")}]` : ""}${this.pdf.structure ? ` /StructParents ${tab} /Tabs /S` : ""} >>`,
      this.id,
    );
  }
}

/** A web address holds plain letters only; any other is written as the web writes it. */
function uri(url: string): string {
  return textString([...url].map((c) => (/[\x21-\x7e]/.test(c) ? c : /\p{Cs}/u.test(c) ? "" : encodeURIComponent(c))).join(""));
}
