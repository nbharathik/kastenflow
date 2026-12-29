// The PDF of a page, or of the pages of a project: the browser lays the page out as it does on the screen, and what it set is painted
// on sheets of paper as text, lines and pictures. No printer's dialog is in the way, and the words stay words.

import { PdfDocument, type Bookmark, type PdfPage } from "@kasten-slides/react/export-kit";

import { documentParts } from "../html/document";
import { fileStem } from "../names";
import { measured } from "../pictures";
import type { Asset, ExportSet, Writer } from "../types";
import { paintOf } from "./colour";
import { Fonts } from "./fonts";
import { Looks } from "./looks";
import { print, type Link, type Printed } from "./paint";
import { Pace } from "./pause";
import { Pictures } from "./pictures";
import { Reader, type Heading } from "./read";
import { fit, openSheet, paperSize, writeOut, type PaperSize } from "./sheet";
import { Words } from "./text";

/** The set with the size of each of its pictures: the page is laid out by them, before any is drawn. */
async function sized(set: ExportSet, pace: Pace): Promise<ExportSet> {
  const assets = new Map<string, Asset>();
  for (const [path, asset] of set.assets) {
    await pace.step();
    assets.set(path, asset.type.startsWith("image/") ? await measured(asset) : asset);
  }
  return { ...set, assets };
}

/** Headings as bookmarks, the lower ones under the higher. */
function nested(headings: readonly Heading[], where: Printed["where"]): Bookmark[] {
  const top: Bookmark[] = [];
  const open: { level: number; mark: Bookmark }[] = [];
  for (const heading of headings) {
    if (!heading.text) continue;
    const mark: Bookmark = { title: heading.text, ...where(heading), children: [] };
    while (open.length > 0 && open.at(-1)!.level >= heading.level) open.pop();
    (open.at(-1)?.mark.children ?? top).push(mark);
    open.push({ level: heading.level, mark });
  }
  return top;
}

/** Writes the number at the foot of a sheet. */
const numbered = (fonts: Fonts, family: string, size: PaperSize, colour: string) => (page: PdfPage, n: number): void => {
  const font = fonts.pick(fonts.chain(family, 400, false), "1");
  if (!font) return;
  const text = String(n);
  const x = (size.width - font.encode(text).width * 11) / 2;
  page.tagged(null, () => page.text(font, 11, size.height - size.margin * 0.5, paintOf(colour), [{ text, x }]));
};

function joinLinks(links: readonly Link[], places: ReadonlyMap<string, { page: PdfPage; y: number }>): void {
  for (const { page, box, href, mark } of links) {
    const words = mark.link!.words;
    if (href.startsWith("#")) {
      const to = places.get(href.slice(1));
      if (to) page.link(box, to, { words, tag: mark.tag });
    } else if (/^(?:https?|mailto|tel):/i.test(href)) page.link(box, { url: href }, { words, tag: mark.tag });
  }
}

export const write: Writer = async (given, choices, job) => {
  const pace = new Pace(job.signal);
  job.progress?.({ doing: "Preparing the pages", done: 0, total: 0 });
  const set = await sized(given, pace);
  // The page is laid out with stand-ins of the right size: the pictures themselves go straight into the file.
  const shown: Asset[] = [];
  const parts = await documentParts(set, choices, {
    for: "paper",
    address: (asset) => `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${asset.width ?? 300}' height='${asset.height ?? 150}'/%3E%3C!--${shown.push(asset) - 1}--%3E`,
  });
  await pace.step();
  const size = paperSize(choices.paper);
  const pdf = new PdfDocument({ title: parts.title, lang: parts.lang, creator: "KastenFlow" });
  const sheet = openSheet(parts.css, size, parts.lang);
  try {
    const { page, root } = sheet;
    const view = page.defaultView!;
    const pictureOf = (img: HTMLImageElement) => shown[Number(/%3C!--(\d+)--%3E$/.exec(img.getAttribute("src") ?? "")?.[1] ?? -1)] ?? null;
    const fonts = new Fonts(pdf, page);
    const files = new Pictures(pdf);
    const looks = new Looks(page, fonts, pace);
    const words = new Words(pdf, page, fonts);
    const made = new DOMParser().parseFromString(parts.body, "text/html");
    const holder = made.querySelector(".set") ?? made.body;
    const pieces = Array.from(holder.children) as HTMLElement[];
    const steps = pieces.length + set.assets.size;
    let done = 0;
    const tell = (doing: string) => job.progress?.({ doing, done: Math.min(done, steps), total: steps });
    const ground = paintOf(view.getComputedStyle(root).backgroundColor);
    const [family, faint] = [view.getComputedStyle(root).fontFamily, view.getComputedStyle(root).getPropertyValue("--faint").trim() || "#777"];
    await fonts.prepare([{ cut: { family: "Inter", weight: 400, italic: false }, text: new Set("0123456789") }]);

    const foot = numbered(fonts, family, size, faint);
    const links: Link[] = [];
    const places = new Map<string, { page: PdfPage; y: number }>();
    const bookmarks: Bookmark[] = [];
    for (const piece of pieces) {
      tell("Laying out the pages");
      const own = page.adoptNode(piece);
      root.replaceChildren(own);
      writeOut(own);
      const reader = new Reader(pdf, page, fonts, looks, words, files, pictureOf, size.textHeight, pace);
      await fonts.prepare(await looks.needs(root));
      await Promise.all(Array.from(own.querySelectorAll("img"), (img) => img.decode().catch(() => undefined /* It has its size without it. */)));
      await pace.step();
      fit(root);
      await pace.step();
      looks.measure(root);
      await reader.read(root, ground);
      await reader.ready(() => {
        done++;
        tell("Placing the pictures");
      });
      const first = pdf.pages.length;
      const printed = await print(pdf, reader.flow, size, ground, pace, foot);
      links.push(...printed.links);
      for (const [id, place] of reader.places) places.set(id, printed.where(place));
      const inner = nested(reader.headings, printed.where);
      if (pieces.length > 1) bookmarks.push({ title: own.querySelector(".title")?.textContent?.trim() || "Contents", page: pdf.pages[first]!, y: 0, children: inner });
      else bookmarks.push(...inner);
      done++;
    }
    joinLinks(links, places);
    pdf.outline(bookmarks);
    tell("Writing the file");
    await pace.step();
    const bytes = await pdf.finish();
    return { name: `${fileStem(set.title)}.pdf`, files: [{ name: `${fileStem(set.title)}.pdf`, bytes, type: "application/pdf" }] };
  } finally {
    sheet.close();
  }
};
