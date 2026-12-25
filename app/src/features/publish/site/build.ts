// From what may leave the vault to the finished files of a site, and the list
// of all of it that the person sees before anything is sent. Nothing is sent
// from here.

import { languageOf } from "@kasten-slides/react/language-of";
import { escapeHtml, pageLanguage, pageToHtml, readPage, type Block, type Inline, type Page, type Picture, type Resolver, type Target } from "@kastenflow/web-viewer/render";

import { COVERS, isPictureCover } from "../../pages/page/covers";
import type { PublishedNow, PublishedPage, PublishSource, SiteFile, SourcePage } from "../types";
import { clean, picturesIn, withoutProperties, type Cleaned } from "./clean";
import { browserDraw, type Draw } from "./draw";
import { look } from "./look";
import { firstWords, outlineOf, sectionOf, shortened, underTitle } from "./outline";
import { documentOf, plainDocument, selfContained, treeOf, type Document } from "./page";
import { base64, drawn, loadPicture, type Loaded, type SitePicture } from "./pictures";
import { addressOf, decoded, Places, relative } from "./resolve";
import type { DrawnSlide } from "./slides";

export type { Draw } from "./draw";

/** What the pages are built against. */
export interface Around {
  /** The site's address, ending in a slash; null while there is none. */
  siteUrl: string | null;
  /** Search engines may list the pages. */
  listed: boolean;
  /** What is on the site already: links to those pages work. */
  published: PublishedNow[];
  /** The bytes of a file of the vault: a picture, the picture of a diagram (`library/flow.drawio.svg`), or the deck. */
  readAsset(path: string): Promise<Uint8Array>;
  /** The pictures and diagrams (`library/flow.drawio`) of the vault, by path. */
  files: string[];
  cite?: Resolver["cite"];
  /** A chart of a tag that stands in a page: its picture as an SVG and its numbers. Null when that view is no chart. */
  chart?(tag: string, view: string): Promise<SiteChart | null>;
  /** Makes pictures of drawings; a test puts its own in. */
  draw?: Draw;
}

export interface SiteChart {
  name: string;
  svg: string;
  numbers: { columns: string[]; rows: string[][] };
}

export interface SiteBuild {
  files: SiteFile[];
  pages: { path: string; title: string; /** From the site's root, ending in a slash. */ address: string; page: PublishedPage }[];
  pictures: { /** Its path in the vault, or what it is in words. */ from: string; file: string; /** Titles of the pages that show it. */ on: string[] }[];
  /** The words that go out as text beside the picture of a deck's slide. */
  slides: { number: number; text: string[] }[];
  /** Links that become plain text, since what they lead to is not published. */
  plain: { page: string; words: string }[];
  /** What is left out of a page, in plain words. */
  dropped: { page: string; what: string }[];
  /** A page as one HTML text for a sandboxed frame: its style and pictures inside it, and no links that leave. */
  preview(address: string): string;
}

/** The column a page's text stands in, in CSS pixels: a picture is never shown wider. */
const COLUMN = 680;
/** What a picture in a slide's alternative text may say; all of it stands under the slide. */
const LONGEST_ALT = 400;

/** Every picture that goes out, once, with the pages it is on. */
class Pictures {
  readonly all = new Map<string, SitePicture & { from: string; on: string[] }>();
  add(picture: SitePicture, from: string, on: string): SitePicture {
    const known = this.all.get(picture.file.path);
    if (!known) this.all.set(picture.file.path, { ...picture, from, on: [on] });
    else if (!known.on.includes(on)) known.on.push(on);
    return picture;
  }
}

export async function buildSite(source: PublishSource, around: Around): Promise<SiteBuild> {
  const draw = around.draw ?? browserDraw;
  const pictures = new Pictures();
  const address = (page: SourcePage) => addressOf(source.slug, page.slug);
  const tree = source.kind === "deck" ? null : treeOf(source.pages, address);
  const plain: SiteBuild["plain"] = [];
  const dropped: SiteBuild["dropped"] = [];
  const told: SiteBuild["slides"] = [];

  const documents = source.kind === "deck" ? await deckPages() : await notePages();
  const { files: shared, inline } = await look();
  const files: SiteFile[] = [
    { path: "index.html", text: plainDocument("Published pages", "Each page here has a link of its own.", "look/site.css") },
    { path: "404.html", text: plainDocument("This page is not here", "It may have been taken back, or the link is not complete.", `${rootOf(around.siteUrl)}look/site.css`) },
    ...shared,
    ...documents.map((doc) => ({ path: `${doc.address}index.html`, text: documentOf(doc) })),
    ...[...pictures.all.values()].map((p) => p.file),
  ];

  return {
    files,
    pages: source.pages.map((page) => {
      const { path, id, title, slug, mark } = page;
      return { path, title, address: address(page), page: { path, id, title, slug, mark } };
    }),
    pictures: [...pictures.all.values()].map(({ from, file, on }) => ({ from, file: file.path, on })),
    slides: told,
    plain,
    dropped,
    preview: (at) => {
      const text = files.find((f) => f.path === `${at}index.html`)?.text;
      if (text === undefined) throw new Error("This page is not among the ones that go out");
      return selfContained(text, inline, (src) => {
        const picture = pictures.all.get(decoded(new URL(src, `https://site.invalid/${at}`).pathname.slice(1)));
        return picture ? `data:${picture.type};base64,${base64(picture.bytes)}` : null;
      });
    },
  };

  /** What every page has, whatever it is made of. */
  async function frame(page: SourcePage, first: SitePicture | null, language?: string | null): Promise<Omit<Document, "body" | "outline" | "description">> {
    const over = tree && page !== source.pages[0] ? source.title : null;
    const card = first ? null : await draw.card(page.title, over).catch(() => null);
    return {
      title: page.title,
      address: address(page),
      icon: page.icon,
      // What its author said, else what its words leave no doubt about.
      language: page.language ?? language ?? null,
      cover: null,
      card: first ?? (card ? pictures.add(await drawn(source.slug, card), "A card with the title, for the link's preview", page.title) : null),
      siteUrl: around.siteUrl,
      listed: around.listed,
      tree,
    };
  }

  async function deckPages(): Promise<Document[]> {
    const [page] = source.pages;
    if (!page) return [];
    const slides = await draw.slides(await around.readAsset(page.path), around.readAsset);
    const shown: { slide: DrawnSlide; picture: SitePicture }[] = [];
    for (const slide of slides) shown.push({ slide, picture: pictures.add(await drawn(source.slug, slide.png), `Slide ${slide.number}`, page.title) });
    told.push(...slides.map(({ number, title, text }) => ({ number, text: text.length > 0 ? text : title ? [title] : [] })).filter((slide) => slide.text.length > 0));
    const body = shown.map(({ slide, picture }, i) => slideHtml(slide, picture, relative(address(page), picture.file.path), i === 0)).join("\n");
    const words = slides.flatMap((s) => s.text).join(" ").replace(/\s+/g, " ");
    return [{ ...(await frame(page, shown[0]?.picture ?? null, languageOf(words))), wide: true, outline: [], description: shortened(words, 180), body }];
  }

  async function notePages(): Promise<Document[]> {
    const places = new Places(source, around.published, around.files);
    const read = source.pages.map((page) => {
      const { body, had } = withoutProperties(page.body);
      return { page, had, tree: readPage(body, places.resolver(page.path, around.cite)), cover: pictureCover(page, places) };
    });

    // A chart in a page goes out as a picture with its numbers under it.
    const charts = new Map<string, string>();
    for (const { tree } of read) tree.blocks = await drawCharts(tree.blocks, around, charts);

    // Pictures first: only what could be read has a place in a page.
    const wanted = new Set(read.flatMap((r) => [...picturesIn(r.tree), ...(r.cover ? [r.cover] : [])]));
    const loaded = new Map<string, Loaded>();
    for (const path of wanted) loaded.set(path, await loadPicture(path, source.slug, async (at) => (charts.has(at) ? new TextEncoder().encode(charts.get(at)) : around.readAsset(at)), draw));
    const pictureAt = (path: string): SitePicture | null => {
      const found = loaded.get(path);
      return found && !("problem" in found) ? found : null;
    };

    const inside = new Set(source.pages.map((p) => p.path));
    const cleaned = new Map<string, Cleaned>();
    for (const { page, had, tree: whole, cover } of read) {
      const result = clean(whole, { shows: (path) => pictureAt(path) !== null, within: (path) => inside.has(path) && path !== page.path });
      cleaned.set(page.path, { ...result, page: underTitle(result.page, page.title) });
      const missing = [...picturesIn(whole), ...(cover ? [cover] : [])].flatMap((path) => {
        const found = loaded.get(path);
        return found && "problem" in found ? [found.problem] : [];
      });
      plain.push(...result.plain.map((words) => ({ page: page.title, words })));
      dropped.push(...[...(had ? ["Properties written at the top of the text"] : []), ...new Set(missing), ...result.dropped].map((what) => ({ page: page.title, what })));
    }

    const math = read.some((r) => r.tree.math) ? (await import("./math")).mathml : undefined;
    return Promise.all(
      read.map(async ({ page, cover }) => {
        const own = cleaned.get(page.path)!.page;
        const shown: SitePicture[] = [];
        const body = write(page, own, shown);
        const picture = cover ? pictureAt(cover) : null;
        if (picture) pictures.add(picture, cover!, page.title);
        // The picture of a shared link: one that every reader of links can show.
        const first = [...(picture ? [picture] : []), ...shown].find((p) => /png|jpeg|webp|gif/.test(p.type) && (p.size?.w ?? 0) >= 200) ?? null;
        return {
          ...(await frame(page, first, pageLanguage(own))),
          cover: picture ? { picture } : coverName(page.cover),
          outline: outlineOf(own),
          description: firstWords(own),
          body,
        };
      }),
    );

    function write(page: SourcePage, own: Page, shown: SitePicture[]): string {
      const here = address(page);
      let embeds = 0;
      const known = (picture: Picture) => (picture.from === "vault" ? pictureAt(picture.path) : null);
      const draws = (content: Page, ids: string): string =>
        pageToHtml(content, {
          dropRaw: true,
          ids,
          ...(math ? { math } : {}),
          href: (target) => hrefOf(target, here),
          src: (picture) => {
            const found = known(picture);
            if (!found || picture.from !== "vault") return null;
            shown.push(pictures.add(found, picture.path, page.title));
            return relative(here, found.file.path);
          },
          size: (picture, scale) => {
            const size = known(picture)?.size;
            if (!size) return null;
            const w = Math.max(1, Math.min(size.w, COLUMN) * scale);
            return { w, h: Math.max(1, (w * size.h) / size.w) };
          },
          // One page inside another; a page inside that one is a link.
          embed: (target, heading) => {
            const content = target.to === "note" && !ids ? cleaned.get(target.path)?.page : undefined;
            const part = content && heading ? sectionOf(content, heading) : content;
            if (!part || target.to !== "note") return null;
            const inner = draws(part, `in${++embeds}-`);
            return `<section class="embed"><p class="embed-title"><a href="${escapeHtml(hrefOf(target, here) ?? "./")}">${escapeHtml(heading ? `${target.title} › ${heading}` : target.title)}</a></p>${inner}</section>`;
          },
        });
      return draws(own, "");
    }

    function hrefOf(target: Target, here: string): string | null {
      if (target.to === "web") return target.href;
      if (target.to !== "note") return null;
      const place = places.at(target.path);
      if (!place) return null;
      const way = relative(here, place.address);
      if (!target.heading) return way;
      const wantedHead = target.heading.trim().toLowerCase();
      const id = headingsOf(cleaned.get(place.path)?.page).get(wantedHead);
      return id ? `${place.address === here ? "" : way}#${id}` : way;
    }
  }
}

/** The blocks with each chart among them drawn: its picture, and its numbers behind a line that opens. */
async function drawCharts(list: readonly Block[], around: Around, drawn: Map<string, string>): Promise<Block[]> {
  const out: Block[] = [];
  for (const block of list) {
    if (block.type === "columns") out.push({ ...block, columns: await Promise.all(block.columns.map((column) => drawCharts(column, around, drawn))) });
    else if (block.type === "quote" || block.type === "callout" || block.type === "toggle") out.push({ ...block, children: await drawCharts(block.children, around, drawn) });
    else {
      const chart = block.type === "embed" && block.target.to === "file" && block.target.kind === "database" ? await around.chart?.(block.target.title, block.heading) : null;
      if (!chart) {
        out.push(block);
        continue;
      }
      // Not the words of the description: `clean` takes a description that only repeats the file's name out.
      const path = `Drawn from the view “${chart.name}”.svg`;
      drawn.set(path, chart.svg);
      const words = (text: string): Inline[] => (text ? [{ type: "text", text }] : []);
      const { columns, rows } = chart.numbers;
      out.push({ type: "figure", picture: { from: "vault", path }, alt: `Chart: ${chart.name}`, caption: "", scale: 1 });
      out.push({ type: "toggle", open: false, summary: words("The numbers"), children: [{ type: "table", align: columns.map((_, i) => (i === 0 ? null : "right")), head: columns.map(words), rows: rows.map((row) => row.map(words)) }] } as Block);
    }
  }
  return out;
}

function headingsOf(page: Page | undefined): Map<string, string> {
  const ids = new Map<string, string>();
  const gather = (list: Page["blocks"]): void => {
    for (const block of list) {
      if (block.type === "heading") ids.set(block.text.toLowerCase(), ids.get(block.text.toLowerCase()) ?? block.id);
      else if (block.type === "columns") block.columns.forEach(gather);
      else if (block.type === "quote" || block.type === "callout" || block.type === "toggle") gather(block.children);
    }
  };
  gather(page?.blocks ?? []);
  return ids;
}

function slideHtml(slide: DrawnSlide, picture: SitePicture, src: string, first: boolean): string {
  const says = slide.text.join(". ").replace(/\s+/g, " ") || slide.title;
  const alt = shortened(`Slide ${slide.number}${says ? `: ${says}` : ""}`, LONGEST_ALT);
  const size = picture.size ? ` width="${Math.round(picture.size.w)}" height="${Math.round(picture.size.h)}"` : "";
  const words = slide.text.length > 0 ? `<details><summary>Text of this slide</summary>${slide.text.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}</details>` : "";
  return `<section class="slide"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${size}${first ? "" : ' loading="lazy"'}>${words}</section>`;
}

/** The vault path of a page's cover when that is a picture. */
function pictureCover(page: SourcePage, places: Places): string | null {
  if (!page.cover || !isPictureCover(page.cover)) return null;
  const found = places.resolver(page.path).picture(page.cover);
  return found.from === "vault" ? found.path : null;
}

function coverName(cover: string | null): { name: string } | null {
  return COVERS.some((c) => c.id === cover?.trim()) ? { name: cover!.trim() } : null;
}

/** The path the site stands under: a page for a wrong address is shown at any depth. */
function rootOf(siteUrl: string | null): string {
  try {
    return siteUrl ? new URL(siteUrl).pathname : "/";
  } catch {
    return "/";
  }
}
