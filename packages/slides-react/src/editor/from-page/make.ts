// Markdown of a page as elements of a slide, in the deck's own look: what of it fits in a place at a size that can be read, and what is left.
// Each element remembers the page and the blocks it was made from.

import { DeckEngine, pageFingerprint, pageFit, pageMadeOf } from "@kasten-slides/wasm";
import type { Deck, Element, PageSource } from "@kasten-slides/wasm";

import { picturesOf, readBody, sourceOf } from "../../pages/insert.ts";
import { DIAGRAM_KEY, REVISION_KEY } from "../diagrams.ts";
import type { HostPage, SlidesHost } from "../host.ts";
import { mermaidOf } from "../media/mermaid.ts";
import type { Box } from "../session/types.ts";
import { type Embedded, withEmbeds } from "./embeds.ts";
import { placeOf } from "./find.ts";
import { partsOf } from "./parts.ts";

/** Blocks of a page, with everything a slide needs to know of them read. */
export interface Ready {
  page: HostPage;
  /** The page's words now; null when the host cannot read it. */
  body: string | null;
  /** The blocks, as a slide shows them. */
  markdown: string;
  embeds: Embedded;
  sizes: Record<string, [number, number]>;
}

const fileName = (path: string): string => (path.split(/[\\/]/).pop() ?? path).replace(/\.(?:md|markdown)$/i, "").replace(/[-_]/g, " ");

export async function readyBlocks(host: SlidesHost, path: string, markdown: string): Promise<Ready> {
  // A page that cannot be read now still gives what was dragged out of it.
  const page = await readBody(host, path).catch(() => undefined);
  const embeds = await withEmbeds(host, markdown);
  const sizes = await picturesOf(host, embeds.markdown);
  for (const [name, { width, height }] of embeds.diagrams) if (width && height) sizes[name] = [width, height];
  return { page: page ? { path, title: page.title || fileName(path), ...(page.id ? { id: page.id } : {}), ...(page.icon ? { icon: page.icon } : {}) } : { path, title: fileName(path) }, body: page?.body ?? null, markdown: embeds.markdown, embeds, sizes };
}

export interface Place {
  box: Box;
  style?: string | null | undefined;
  list?: PageFitList;
}
type PageFitList = Parameters<typeof pageFit>[0]["list"];

const FLOW = /^\s*(?:flowchart|graph)\b/;

/** A flowchart written as text, drawn as boxes and arrows in `box`; null when it is no flowchart that can be drawn. */
export function drawnFlow(deck: Deck, code: string, box: Box): Element | null {
  const [slide] = deck.slides;
  if (!FLOW.test(code) || !slide) return null;
  // Drawn on a slide of its own, so that the deck gets the finished drawing in the same step as everything else.
  const scratch = DeckEngine.open(JSON.stringify({ ...deck, slides: [{ ...slide, elements: [] }], sections: [] }), 1);
  try {
    scratch.apply("add_mermaid", { slide: slide.id, source: code, box });
    return scratch.deck.slides[0]?.elements.find((element) => mermaidOf(element) !== null) ?? null;
  } catch {
    // Another kind of diagram: it stays the text it is.
    return null;
  } finally {
    scratch.dispose();
  }
}

const codeOf = (element: Element): string | null => (element.type === "code" ? ((element as unknown as { code?: string }).code ?? null) : null);

/** The element with what a slide adds to what the page says: a flowchart is drawn, and a diagram's picture can be edited. */
function finished(deck: Deck, element: Element, markdown: string, { embeds }: Ready): Element {
  const code = codeOf(element);
  if (code !== null && /^\s*(?:`{3,}|~{3,})\s*mermaid\b/i.test(markdown)) return drawnFlow(deck, code, { x: element.x ?? 0, y: element.y ?? 0, w: element.w ?? 1, h: element.h ?? 1 }) ?? element;
  const diagram = element.type === "image" ? embeds.diagrams.get(element.src) : undefined;
  return diagram ? Object.assign({ ...element }, { [DIAGRAM_KEY]: diagram.source }, diagram.rev ? { [REVISION_KEY]: diagram.rev } : {}) : element;
}

/** What an element keeps of the blocks it was made from. */
export function blockSource({ page, body, embeds }: Ready, markdown: string, element: Element): PageSource {
  const said = embeds.back(markdown);
  return sourceOf(page, "block", { sync: true, markdown: said, hash: pageFingerprint(said), made: pageMadeOf(element), ...(body !== null ? (placeOf(body, said) ?? {}) : {}) });
}

export interface MadeElement {
  element: Element;
  markdown: string;
}

/** The elements of what fits in the place, and the Markdown of what is left. */
export function makeBlocks(deck: Deck, ready: Ready, markdown: string, place: Place, how: { force?: boolean; all?: boolean } = {}): { made: MadeElement[]; rest: string } {
  const fit = pageFit({ theme: deck.theme, markdown, area: place.box, style: place.style ?? null, list: place.list ?? null, sizes: ready.sizes, ...how });
  return { made: fit.made.map((made) => ({ markdown: made.markdown, element: finished(deck, made.element, made.markdown, ready) })), rest: partsOf(fit.rest).length > 0 ? fit.rest : "" };
}
