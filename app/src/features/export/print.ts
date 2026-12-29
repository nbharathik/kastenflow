// The page on paper: the same HTML as the PDF's, given to the computer's own print dialog, and as a whole document for the preview.

import { escapeHtml } from "@kastenflow/web-viewer/render";

import { documentParts, type DocumentParts } from "./html/document";
import type { ExportChoices, ExportSet, Paper } from "./types";

/** A sheet's width and the margin round the text, in millimetres. */
export const SHEETS: Record<Paper, { size: string; width: number; height: number }> = {
  a4: { size: "A4", width: 210, height: 297 },
  letter: { size: "letter", width: 215.9, height: 279.4 },
};
export const MARGIN = 18;

const pageRule = (paper: Paper): string => `@page{size:${SHEETS[paper].size};margin:${MARGIN}mm}`;

function whole({ css, body, lang, title }: DocumentParts, paper: Paper): string {
  const screen = `@media screen{.set{width:${SHEETS[paper].width - 2 * MARGIN}mm;max-width:calc(100vw - 32px);margin:0 auto;padding:${MARGIN}mm 0}}`;
  return `<!DOCTYPE html><html${lang ? ` lang="${escapeHtml(lang)}"` : ""}><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${css}\n${pageRule(paper)}\n${screen}</style></head><body>${body}</body></html>`;
}

/** The pages as they come out on paper, as one document that needs nothing from outside. On a screen it stands on a sheet's width. */
export const paperHtml = async (set: ExportSet, choices: ExportChoices): Promise<string> => whole(await documentParts(set, choices, { for: "paper" }), choices.paper);

/** The smallest a table or a formula is made to fit, in pixels: below it nobody reads it. */
const SMALLEST = 5;

/** Makes tables and formulas that are wider than the sheet smaller, since paper has no scrolling. For a document that is laid out. */
export function fitPaper(root: ParentNode): void {
  for (const box of root.querySelectorAll<HTMLElement>(".table, div.math")) {
    const inner = box.querySelector<HTMLElement>("table, .katex");
    if (!inner) continue;
    // Its borders and spaces do not shrink with its letters, so once is not always enough.
    for (let tries = 0; tries < 5; tries++) {
      const wide = Math.max(inner.scrollWidth, box.scrollWidth);
      const size = parseFloat(getComputedStyle(inner).fontSize);
      if (!(box.clientWidth > 0) || wide <= box.clientWidth + 1 || !(size > SMALLEST)) break;
      inner.style.fontSize = `${Math.max(SMALLEST, Math.floor(size * (box.clientWidth / wide) * 10) / 10)}px`;
    }
  }
}

/** How long pictures and fonts are waited for, in milliseconds: one that never comes does not keep the page from the printer. */
const PATIENCE = 15_000;

/** Resolves when the fonts and pictures under `root` are there. */
export async function settled(root: ParentNode, fonts: FontFaceSet | undefined): Promise<void> {
  const pictures = [...root.querySelectorAll("img")].map((image) => image.decode().catch(() => undefined)); // One that cannot be drawn prints as its words.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const enough = new Promise<void>((done) => (timer = setTimeout(done, PATIENCE)));
  await Promise.race([Promise.all([...pictures, fonts?.ready]), enough]);
  clearTimeout(timer);
}

interface Laid {
  root: ParentNode;
  /** The window whose dialog prints it. */
  view: Window;
  fonts: FontFaceSet | undefined;
  remove(): void;
}

const AWAY = "position:fixed;top:0;left:-20000px;border:0;";

/** In a frame of its own, out of sight but laid out. */
function inFrame(html: string, paper: Paper): Laid {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `${AWAY}width:${SHEETS[paper].width - 2 * MARGIN}mm;height:${SHEETS[paper].height}mm`;
  document.body.append(frame);
  const page = frame.contentDocument!;
  page.open();
  page.write(html);
  page.close();
  return { root: page, view: frame.contentWindow!, fonts: page.fonts, remove: () => frame.remove() };
}

/** In the window's own page, the only thing printed: for a window that can print nothing but itself. A shadow root keeps the two styles apart. */
function inPage({ css, body }: DocumentParts, paper: Paper): Laid {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.className = "kasten-export-paper";
  const style = document.createElement("style");
  style.textContent = `${pageRule(paper)}
@media screen{.kasten-export-paper{${AWAY}width:${SHEETS[paper].width - 2 * MARGIN}mm}}
@media print{body>*:not(.kasten-export-paper){display:none!important}html,body{height:auto!important;overflow:visible!important;background:#fff!important}}`;
  const root = host.attachShadow({ mode: "open" });
  const own = document.createElement("style");
  own.textContent = css;
  const parsed = new DOMParser().parseFromString(body, "text/html");
  root.append(own, ...parsed.body.childNodes);
  document.head.append(style);
  document.body.append(host);
  return {
    root,
    view: window,
    fonts: document.fonts,
    remove() {
      host.remove();
      style.remove();
    },
  };
}

/** Whether `print` is the browser's. On macOS the desktop app puts its own there, since the system's web view has none, and only in the window itself. */
const printsFrames = (): boolean => /\[native code\]/.test(Function.prototype.toString.call(window.print));

/** How long a printout may stay when nothing says that its dialog closed, in milliseconds. */
const LONGEST = 10 * 60_000;

let endLast: (() => void) | null = null;

/** Opens the print dialog on the pages and clears up when it closes. Asking again ends the one before. */
export async function printSet(set: ExportSet, choices: ExportChoices): Promise<void> {
  endLast?.();
  // Ink on paper, whatever the window looks like.
  const parts = await documentParts(set, { ...choices, theme: "light" }, { for: "paper" });
  const laid = printsFrames() ? inFrame(whole(parts, choices.paper), choices.paper) : inPage(parts, choices.paper);
  let end = (): void => {};
  const ended = new Promise<void>((done) => (end = done));
  endLast = end;
  // A window that never says its dialog closed says it with the first click or key it takes again.
  const signs = [
    [laid.view, "afterprint"],
    [document, "pointerdown"],
    [document, "keydown"],
  ] as const;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  void ended.then(() => (over = true));
  // The dialog names a file saved from it by the title of the window.
  const named = document.title;
  try {
    await Promise.race([settled(laid.root, laid.fonts), ended]);
    if (over) return;
    fitPaper(laid.root);
    for (const [target, name] of signs) target.addEventListener(name, end, true);
    timer = setTimeout(end, LONGEST);
    document.title = parts.title;
    laid.view.focus();
    // On macOS the app asks the system for its dialog and answers later, with an error when it may not.
    await (laid.view.print() as unknown);
    await ended;
  } finally {
    clearTimeout(timer);
    for (const [target, name] of signs) target.removeEventListener(name, end, true);
    if (document.title === parts.title) document.title = named;
    laid.remove();
    if (endLast === end) endLast = null;
  }
}
