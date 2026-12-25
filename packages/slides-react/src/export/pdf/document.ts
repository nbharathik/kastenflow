// A PDF being made: its pages, fonts, pictures, bookmarks and structure. Nothing here needs a browser's page; the bytes come in and the
// file goes out.

import { readFontFile } from "./font-file.ts";
import { packedJpeg, packedPng, type PackedPicture } from "./images.ts";
import { num, PdfObjects, textString } from "./objects.ts";
import { PdfPage } from "./page.ts";
import { hasContent, Tag, tagObject } from "./structure.ts";
import { HiddenFont, TextFont } from "./text-font.ts";

export interface PdfInfo {
  title: string;
  /** The language of its words: `da`, `pt-BR`. */
  lang?: string | null;
  creator?: string;
  created?: Date;
  /** Leave the structure out (`tag` does nothing then). */
  tagged?: boolean;
  /** Write a file a person can read in an editor, for tests. */
  plain?: boolean;
}

export interface PdfPicture {
  id: number;
  width: number;
  height: number;
}

export interface Bookmark {
  title: string;
  page: PdfPage;
  /** Where on the page, from its top, in the page's units. */
  y: number;
  children?: Bookmark[];
}

const xml = (text: string) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!).replace(/[\ufffe\uffff]|\p{Cc}/gu, " ");

function metadata(info: Required<Pick<PdfInfo, "title" | "creator" | "created">>, lang: string | null): Uint8Array {
  const when = info.created.toISOString().replace(/\.\d+Z$/, "Z");
  return new TextEncoder().encode(`<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
<dc:format>application/pdf</dc:format>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(info.title)}</rdf:li></rdf:Alt></dc:title>${lang ? `\n<dc:language><rdf:Bag><rdf:li>${xml(lang)}</rdf:li></rdf:Bag></dc:language>` : ""}
<xmp:CreatorTool>${xml(info.creator)}</xmp:CreatorTool><xmp:CreateDate>${when}</xmp:CreateDate><xmp:ModifyDate>${when}</xmp:ModifyDate><pdf:Producer>${xml(info.creator)}</pdf:Producer>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="r"?>`);
}

export class PdfDocument {
  readonly objects: PdfObjects;
  readonly pages: PdfPage[] = [];
  /** The document in the file's structure; tags for headings and paragraphs are added to it. Null in a file without one. */
  readonly structure: Tag | null;
  private readonly tree: number;
  private fonts: (TextFont | HiddenFont)[] = [];
  private hidden: HiddenFont | null = null;
  private alphas = new Map<string, number>();
  private bookmarks: readonly Bookmark[] = [];
  private written = 0;
  private annotationTags: Tag[] = [];
  private pieces = 0;

  constructor(private readonly info: PdfInfo) {
    this.objects = new PdfObjects(info.plain);
    this.tree = this.objects.reserve();
    this.structure = info.tagged === false ? null : new Tag("Document");
  }

  /** A page of this size in points. `scale` is how many points one of its units is: 0.75 to paint in CSS pixels. */
  addPage(width: number, height: number, scale = 1): PdfPage {
    const page = new PdfPage(this, width, height, scale);
    this.pages.push(page);
    return page;
  }

  /** A font from the bytes of a `.ttf` or `.woff` file; null when it is a kind that is not read here. */
  async font(bytes: Uint8Array, name: string): Promise<TextFont | null> {
    const file = await readFontFile(bytes);
    if (!file) return null;
    const font = new TextFont(this.objects.reserve(), file, name);
    this.fonts.push(font);
    return font;
  }

  hiddenFont(): HiddenFont {
    if (!this.hidden) this.fonts.push((this.hidden = new HiddenFont(this.objects.reserve())));
    return this.hidden;
  }

  /** Counts what is painted, in its order. */
  nextPiece(): number {
    return this.pieces++;
  }

  alphaState(alpha: number): number {
    const key = num(Math.min(1, Math.max(0, alpha)));
    let id = this.alphas.get(key);
    if (id === undefined) this.alphas.set(key, (id = this.objects.put(`<< /Type /ExtGState /ca ${key} /CA ${key} >>`)));
    return id;
  }

  private async packed(picture: PackedPicture): Promise<PdfPicture> {
    const { width, height } = picture;
    return { id: await this.objects.stream(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} ${picture.dict}`, picture.bytes, { pack: false }), width, height };
  }

  /** A JPEG or a solid PNG as it is; null for any other picture, which has to come as pixels. */
  async picture(bytes: Uint8Array): Promise<PdfPicture | null> {
    const picture = packedJpeg(bytes) ?? packedPng(bytes);
    return picture && this.packed(picture);
  }

  /** A picture from its pixels, four bytes each as a canvas gives them. What is see-through stays so. */
  async pixels(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): Promise<PdfPicture> {
    const count = width * height;
    const colours = new Uint8Array(count * 3);
    const solid = new Uint8Array(count);
    let clear = false;
    for (let i = 0; i < count; i++) {
      colours[i * 3] = rgba[i * 4]!;
      colours[i * 3 + 1] = rgba[i * 4 + 1]!;
      colours[i * 3 + 2] = rgba[i * 4 + 2]!;
      if ((solid[i] = rgba[i * 4 + 3]!) !== 255) clear = true;
    }
    const head = `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8`;
    const mask = clear ? ` /SMask ${await this.objects.stream(`${head} /ColorSpace /DeviceGray`, solid)} 0 R` : "";
    return { id: await this.objects.stream(`${head} /ColorSpace /DeviceRGB${mask}`, colours), width, height };
  }

  outline(bookmarks: readonly Bookmark[]): void {
    this.bookmarks = bookmarks;
  }

  /** Writes what the pages so far show, so it need not be kept. Links can be added until the file is finished. */
  async flush(upTo = this.pages.length): Promise<void> {
    for (; this.written < upTo; this.written++) await this.pages[this.written]!.writeContent();
  }

  async finish(): Promise<Uint8Array> {
    if (this.pages.length === 0) this.addPage(595.28, 841.89);
    const { objects, info } = this;
    for (const [n, page] of this.pages.entries()) await page.write(this.tree, n, (tag) => 1_000_000 + this.annotationTags.push(tag) - 1);
    objects.put(`<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((page) => `${page.id} 0 R`).join(" ")}] >>`, this.tree);
    for (const [n, font] of this.fonts.entries()) if (font.used) await font.write(objects, n);
    const about = { title: info.title, creator: info.creator ?? "KastenFlow", created: info.created ?? new Date() };
    const lang = info.lang ?? null;
    const xmp = await objects.stream("/Type /Metadata /Subtype /XML", metadata(about, lang), { pack: false });
    const outline = this.writeOutline();
    const structure = this.writeStructure();
    const catalogue = objects.put(
      `<< /Type /Catalog /Pages ${this.tree} 0 R /Metadata ${xmp} 0 R /ViewerPreferences << /DisplayDocTitle true >>${lang ? ` /Lang ${textString(lang)}` : ""}${outline ? ` /Outlines ${outline} 0 R /PageMode /UseOutlines` : ""}${structure ? ` /MarkInfo << /Marked true >> /StructTreeRoot ${structure} 0 R` : ""} >>`,
    );
    const stamp = `D:${about.created.toISOString().replace(/\D/g, "").slice(0, 14)}Z`;
    const facts = objects.put(`<< /Title ${textString(info.title)} /Creator ${textString(about.creator)} /Producer ${textString(about.creator)} /CreationDate (${stamp}) /ModDate (${stamp}) >>`);
    return objects.finish(`/Root ${catalogue} 0 R /Info ${facts} 0 R`);
  }

  private writeOutline(): number | null {
    if (this.bookmarks.length === 0) return null;
    const { objects } = this;
    const count = (list: readonly Bookmark[]): number => list.reduce((sum, one) => sum + 1 + count(one.children ?? []), 0);
    const level = (list: readonly Bookmark[], parent: number, open: boolean): string => {
      const ids = list.map(() => objects.reserve());
      list.forEach((one, i) => {
        const inner = one.children?.length ? `${level(one.children, ids[i]!, false)} /Count ${open ? count(one.children) : -count(one.children)}` : "";
        const [before, after] = [ids[i - 1], ids[i + 1]];
        objects.put(`<< /Title ${textString(one.title)} /Parent ${parent} 0 R${before ? ` /Prev ${before} 0 R` : ""}${after ? ` /Next ${after} 0 R` : ""} /Dest ${one.page.destination(one.y)}${inner} >>`, ids[i]);
      });
      return ` /First ${ids[0]} 0 R /Last ${ids.at(-1)} 0 R`;
    };
    const root = objects.reserve();
    // The first two levels stand open, deeper ones are folded.
    const inner = level(this.bookmarks, root, true);
    const shown = this.bookmarks.reduce((sum, one) => sum + 1 + (one.children?.length ?? 0), 0);
    objects.put(`<< /Type /Outlines${inner} /Count ${shown} >>`, root);
    return root;
  }

  private writeStructure(): number | null {
    if (!this.structure || !hasContent(this.structure)) return null;
    const { objects } = this;
    const root = objects.reserve();
    const number = (tag: Tag): void => {
      if (!hasContent(tag)) return;
      tag.id = objects.reserve();
      for (const kid of tag.kids) if (kid instanceof Tag) number(kid);
    };
    const write = (tag: Tag, up: number): void => {
      if (!tag.id) return;
      objects.put(tagObject(tag, up), tag.id);
      for (const kid of tag.kids) if (kid instanceof Tag) write(kid, tag.id);
    };
    number(this.structure);
    write(this.structure, root);
    const pages = this.pages.flatMap((page, i) => (page.marks.length > 0 ? [`${i} [${page.marks.map((tag) => `${tag.id} 0 R`).join(" ")}]`] : []));
    const links = this.annotationTags.map((tag, i) => `${1_000_000 + i} ${tag.id} 0 R`);
    const parents = objects.put(`<< /Nums [${[...pages, ...links].join(" ")}] >>`);
    objects.put(`<< /Type /StructTreeRoot /K [${this.structure.id} 0 R] /ParentTree ${parents} 0 R /ParentTreeNextKey ${1_000_000 + links.length} >>`, root);
    return root;
  }
}
