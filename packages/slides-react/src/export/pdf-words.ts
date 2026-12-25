// Where the words and the links of a drawn page are. The page's markup is laid out once in the window, out of sight, by the same rules
// its picture is drawn with, and read there: each word with its box, and each link with the address it goes to.

import type { PdfBox, PdfWord } from "./pdf.ts";

export interface PageLink extends PdfBox {
  /** The address as the slide has it: a web address, `slide:` and a slide's id, or a page of the host. */
  href: string;
}

export interface PageWords {
  words: PdfWord[];
  links: PageLink[];
}

/** How long a font may take before the words are measured in what there is, in milliseconds. */
const PATIENCE = 5_000;

/** Letters of scripts written from right to left: a PDF holds its characters in the order they are seen. */
const RIGHT_TO_LEFT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u;

const seen = (word: string): string => (RIGHT_TO_LEFT.test(word) ? [...word].reverse().join("") : word);

const isShown = (box: PdfBox, width: number, height: number): boolean => box.w > 0 && box.h > 0 && box.x < width && box.y < height && box.x + box.w > 0 && box.y + box.h > 0;

/** The words of the page in `root`, which is `width` x `height` units, in the order they are read. */
export function wordsIn(root: HTMLElement, width: number, height: number): PageWords {
  const origin = root.getBoundingClientRect();
  const boxOf = (rect: DOMRect): PdfBox => ({ x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height });
  const words: PdfWord[] = [];
  const links: PageLink[] = [];
  const range = document.createRange();

  // A formula is one thing to read: its LaTeX, over all of it. What draws it is hundreds of single signs in no order.
  const readFormula = (formula: Element): void => {
    const source = formula.querySelector("annotation")?.textContent?.trim();
    const box = boxOf(formula.getBoundingClientRect());
    if (source && isShown(box, width, height)) words.push({ ...box, text: source.replaceAll(/\s+/g, " ") });
  };
  const readText = (node: Text): void => {
    for (const match of node.data.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const [first, ...more] = [...range.getClientRects()].filter((rect) => rect.width > 0);
      if (!first) continue;
      // A word broken over two lines is found where it begins.
      const box = boxOf(more.length === 0 ? first : new DOMRect(first.left, first.top, first.width, first.height));
      if (isShown(box, width, height)) words.push({ ...box, text: seen(match[0]) });
    }
  };
  const visit = (node: Node): void => {
    if (node instanceof Text) readText(node);
    if (!(node instanceof Element)) return;
    // The list of steps a slide hides is still there, and a stand-in for a screen reader is not on the page.
    const { visibility, display } = getComputedStyle(node);
    if (display === "none" || visibility === "hidden") return;
    if (node.classList.contains("katex")) return readFormula(node);
    if (node.tagName === "style" || node.tagName === "STYLE" || node.tagName === "title") return;
    const href = node.getAttribute("data-href") ?? node.getAttribute("data-link") ?? node.getAttribute("href");
    if (href) for (const rect of node.getClientRects()) if (isShown(boxOf(rect), width, height)) links.push({ ...boxOf(rect), href });
    node.childNodes.forEach(visit);
  };
  root.childNodes.forEach(visit);
  return { words, links };
}

/** Lays `html` out, out of sight, and reads it. */
export async function readPage(html: string, width: number, height: number): Promise<PageWords> {
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true");
  root.inert = true;
  // Transparent and not hidden: a hidden page would have no hidden parts to tell from the others.
  root.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1;contain:strict`;
  root.innerHTML = html;
  document.body.append(root);
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const patience = new Promise<void>((done) => {
      timer = setTimeout(done, PATIENCE);
    });
    await Promise.race([Promise.resolve(document.fonts?.ready), patience]);
    clearTimeout(timer);
    return wordsIn(root, width, height);
  } finally {
    root.remove();
  }
}
