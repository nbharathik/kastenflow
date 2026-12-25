// Something on a slide that was made from blocks of a page, held against the page as it is now, and brought up to date with it. It keeps its
// place, its size and what was done to it by hand; the page's words come in the look it has.

import { pageFingerprint, pageMadeOf } from "@kasten-slides/wasm";
import type { Element, TableEl } from "@kasten-slides/wasm";

import { readBody } from "../../pages/insert.ts";
import { boxOf, placeholderOf } from "../../theme/index.ts";
import { DIAGRAM_KEY, REVISION_KEY, diagramOf } from "../diagrams.ts";
import { coverCrop } from "../gallery/crop.ts";
import { mermaidOf } from "../media/mermaid.ts";
import { findElement } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";
import { type Found, findSource, sectionAt } from "./find.ts";
import { type MadeElement, type Place, makeBlocks, readyBlocks } from "./make.ts";
import { mergeParagraphs, mergeTable, wordsOfRow } from "./merge.ts";

type Operations = Parameters<EditorSession["core"]["applyBatch"]>[0];

/** Whether an element was made from some blocks of a page. */
export const isBlock = (element: Element | undefined): boolean => element?.source?.kind === "block" && typeof element.source.markdown === "string";

export interface BlockNow extends Found {
  /** What the page is called now. */
  title: string;
  /** The heading it stands under now. */
  section: string | null;
}

/** What the page says now of the blocks an element was made from; null when the page cannot be read. */
export async function blockNow(session: { host: Parameters<typeof readBody>[0] }, element: Element): Promise<BlockNow | null> {
  const { source } = element;
  const page = source ? await readBody(session.host, source.page) : undefined;
  if (!source || !page) return null;
  const found = findSource(page.body, source);
  return { ...found, title: page.title, section: found.at === null ? null : sectionAt(page.body, found.at) };
}

const flowOf = (markdown: string): string => markdown.split("\n").slice(1, -1).join("\n");

/** What an element says, without how it looks. */
function said(element: Element): string {
  switch (element.type) {
    case "text":
      return element.text.paragraphs.map((paragraph) => paragraph.runs.map((run) => run.t).join("")).join("\n");
    case "table":
      return element.rows.map(wordsOfRow).join("\n");
    case "code":
      return element.code;
    case "math":
      return element.latex.trim();
    case "image":
      return diagramOf(element) ?? element.src;
    default:
      return mermaidOf(element) ?? "";
  }
}

const holderOf = (session: EditorSession, slideId: string, id: string) => {
  const slide = session.deck.slides.find((one) => one.id === slideId);
  const element = slide ? findElement(slide.elements, id) : undefined;
  return slide && element ? { slide, element } : null;
};

/** The element as `markdown` alone makes it, in the place the element has. */
async function madeOf(session: EditorSession, slideId: string, element: Element, markdown: string): Promise<{ made: MadeElement; sizes: Record<string, [number, number]> } | null> {
  const { source } = element;
  const slide = session.deck.slides.find((one) => one.id === slideId);
  if (!slide || !source) return null;
  const ready = await readyBlocks(session.host, source.page, markdown);
  const box = boxOf(session.deck.theme, slide.layout, element) ?? { x: 0, y: 0, w: 400, h: 200 };
  const def = placeholderOf(session.deck.theme, slide.layout, element);
  const place: Place = { box, style: def?.style ?? "body", list: def?.list ?? null };
  const [made] = makeBlocks(session.deck, ready, ready.markdown, place, { all: true }).made;
  return made ? { made, sizes: ready.sizes } : null;
}

/** Whether what the element says was changed on the slide since it was made. A change of its look alone is kept by an update, so it is none. */
export async function changedByHand(session: EditorSession, slideId: string, element: Element): Promise<boolean> {
  const { source } = element;
  if (!source?.markdown || (source.made && source.made === pageMadeOf(element))) return false;
  // Boxes and arrows say more than their text: only the fingerprint knows whether they were moved about.
  if (element.type === "group") return Boolean(source.made);
  const was = await madeOf(session, slideId, element, source.markdown);
  return !was || said(was.made.element) !== said(element);
}

/** The table's rows in the height the table has. */
function heights(table: TableEl, rows: TableEl["rows"]): TableEl["rows"] {
  if (rows.length === table.rows.length || !table.h) return rows;
  const usual = table.h / Math.max(1, table.rows.length);
  const total = rows.reduce((sum, row) => sum + (row.height ?? usual), 0) || 1;
  return rows.map((row) => ({ ...row, height: Math.round(((row.height ?? usual) * (table.h as number) * 100) / total) / 100 }));
}

/** What to change of `now` so that it says what the page says: with what was done by hand kept, or (`replace`) as the page alone makes it. */
function patchFor(was: Element | null, now: Element, next: Element, sizes: Record<string, [number, number]>, box: { w: number; h: number }, replace: boolean): Partial<Element> | null {
  const before = replace ? null : was;
  if (now.type === "text" && next.type === "text") {
    const paragraphs = before?.type === "text" ? mergeParagraphs(before.text.paragraphs, now.text.paragraphs, next.text.paragraphs) : next.text.paragraphs;
    return { text: { ...now.text, paragraphs } } as Partial<Element>;
  }
  if (now.type === "table" && next.type === "table") {
    const merged = before?.type === "table" ? mergeTable(before, now, next) : { rows: next.rows, columns: next.columns };
    return { ...merged, rows: heights(now, merged.rows) } as Partial<Element>;
  }
  if (now.type === "code" && next.type === "code") return { code: next.code, language: next.language } as Partial<Element>;
  if (now.type === "math" && next.type === "math") return { latex: next.latex } as Partial<Element>;
  if (now.type === "image" && next.type === "image") {
    const size = sizes[next.src];
    const own = was?.type === "image" && (now.alt ?? "") !== (was.alt ?? "") && !replace;
    const drawn = diagramOf(next);
    const other = now.src !== next.src;
    // Another picture in the same place: as much of it as the place shows, unpressed.
    const crop = other && !drawn ? { crop: size ? coverCrop({ w: size[0], h: size[1] }, box) : null } : {};
    return { src: next.src, ...(own ? {} : { alt: next.alt ?? null }), ...crop, ...(drawn ? { [DIAGRAM_KEY]: drawn, [REVISION_KEY]: (next as unknown as Record<string, unknown>)[REVISION_KEY] ?? null } : {}) } as Partial<Element>;
  }
  return null;
}

/** The steps that bring an element up to date with what the page says now; none when it cannot be told what to change. */
export async function updateOperations(session: EditorSession, slideId: string, id: string, now: BlockNow, replace = false): Promise<Operations> {
  const first = holderOf(session, slideId, id);
  if (now.state !== "changed" || !first?.element.source?.markdown) return [];
  const old = await madeOf(session, slideId, first.element, first.element.source.markdown);
  const next = await madeOf(session, slideId, first.element, now.markdown);
  // The deck may have changed while the pages were read: what is brought up to date is what stands there now.
  const held = holderOf(session, slideId, id);
  if (!next || !held) return [];
  const { element, slide } = held;
  const source = { markdown: now.markdown, hash: pageFingerprint(now.markdown), at: now.at, part: now.part, section: now.section, ...(now.title ? { title: now.title } : {}) };
  if (element.type === "group") {
    if (mermaidOf(element) === null || mermaidOf(next.made.element) === null) return [];
    return [
      ["update_mermaid", { slide: slideId, id, source: flowOf(now.markdown) }],
      ["patch_elements", { slide: slideId, patches: [{ id, patch: { source: { ...source, made: null } } as never }] }],
    ];
  }
  const box = boxOf(session.deck.theme, slide.layout, element) ?? { w: 1, h: 1 };
  const patch = patchFor(old?.made.element ?? null, element, next.made.element, next.sizes, box, replace);
  const pure = patchFor(null, element, next.made.element, next.sizes, box, true);
  if (!patch || !pure) return [];
  return [["patch_elements", { slide: slideId, patches: [{ id, patch: { ...patch, source: { ...source, made: pageMadeOf({ ...element, ...pure } as Element) } } as never }] }]];
}

/** The steps that leave the slide as it is and take what the page says now as known. */
export function keepOperations(slideId: string, id: string, now: BlockNow): Operations {
  if (now.state !== "changed") return [];
  // It says something else than its page from here on, which the next update has to tell first: so nothing is said of how it was made.
  const source = { markdown: now.markdown, hash: pageFingerprint(now.markdown), at: now.at, part: now.part, section: now.section, made: null };
  return [["patch_elements", { slide: slideId, patches: [{ id, patch: { source } as never }] }]];
}
