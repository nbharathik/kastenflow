// The place a page is laid out in: a frame of its own beside the window's view, with the paper's width and only the paper's styles.

import type { Paper } from "../types";
import { SIGNS } from "./fonts";

/** CSS pixels to a millimetre. */
const MM = 96 / 25.4;

export interface PaperSize {
  /** The sheet, its margins and what is left for the text, in CSS pixels. */
  width: number;
  height: number;
  margin: number;
  textWidth: number;
  textHeight: number;
}

export function paperSize(paper: Paper): PaperSize {
  const [width, height] = paper === "letter" ? [8.5 * 96, 11 * 96] : [210 * MM, 297 * MM];
  const margin = 20 * MM;
  return { width, height, margin, textWidth: width - margin * 2, textHeight: height - margin * 2 };
}

/** What the paper changes of the page's styles: fonts whose files go into the PDF, and nothing that swaps letters for other shapes. */
const rules = (size: PaperSize): string => `
*,*::before,*::after{font-variant-ligatures:none!important;font-variant-numeric:normal!important;font-feature-settings:normal!important;font-synthesis:none!important;text-rendering:geometricPrecision!important;animation:none!important;transition:none!important}
body{overflow:hidden}
.set{font-family:Inter,"${SIGNS}",ui-sans-serif,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji";font-kerning:normal}
.set :is(code,pre){font-family:"Roboto Mono","${SIGNS}",ui-monospace,Menlo,Consolas,monospace;font-kerning:none}
.set .code-lang{display:block;margin-bottom:6px;font-family:Inter,sans-serif}
.set pre[data-lang]::before{content:none}
.katex{font-kerning:none}
.set .fit{font-size:1em!important}
.set img{max-height:${Math.floor(size.textHeight * 0.88)}px}
`;

export interface Sheet {
  page: Document;
  root: HTMLElement;
  close(): void;
}

export function openSheet(css: string, size: PaperSize, lang: string | null): Sheet {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${size.textWidth}px;height:${size.textHeight}px;border:0;visibility:hidden;pointer-events:none`;
  document.body.append(frame);
  const page = frame.contentDocument!;
  page.open();
  // Written out, because a frame that is left empty is laid out by the rules of old pages.
  page.write("<!doctype html><html><head></head><body></body></html>");
  page.close();
  if (lang) page.documentElement.lang = lang;
  const style = page.createElement("style");
  // The fonts are given to the page as the files the PDF holds; the style's own copies would be others.
  style.textContent = css.replace(/@font-face\s*\{[^}]*\}/g, "") + rules(size);
  page.head.append(style);
  const root = page.createElement("div");
  root.className = "set";
  page.body.append(root);
  return { page, root, close: () => frame.remove() };
}

/** Writes out what the styles only draw, so that it can be measured like any text. */
export function writeOut(root: HTMLElement): void {
  for (const pre of root.querySelectorAll<HTMLElement>("pre[data-lang]")) {
    const label = root.ownerDocument.createElement("span");
    label.className = "code-lang";
    label.textContent = pre.dataset.lang ?? "";
    label.style.cssText = "color:var(--faint);font-size:12px";
    pre.prepend(label);
  }
}

/** Makes what is wider than the paper as small as it has to be: a long formula, a table of many columns. */
export function fit(root: HTMLElement): void {
  const width = root.getBoundingClientRect().width;
  const smaller = (list: { el: HTMLElement; by: number }[]) => {
    for (const { el, by } of list) if (by < 0.995) el.style.fontSize = `${Math.max(3, Number.parseFloat(getComputedStyle(el).fontSize) * by)}px`;
  };
  const formulas = [...root.querySelectorAll<HTMLElement>(".katex-display > .katex, .math > .katex")].map((el) => {
    const room = (el.closest("p,li,td,th,div") ?? el).getBoundingClientRect().width;
    const bases = [...el.querySelectorAll<HTMLElement>(".katex-html > .katex-base")].map((base) => base.getBoundingClientRect().width);
    const tag = el.querySelector(".katex-html > .katex-tag")?.getBoundingClientRect().width ?? 0;
    // One in a line may go on in the next at each of its parts; one on its own does not.
    const all = el.parentElement!.classList.contains("katex-display") ? bases.reduce((sum, w) => sum + w, 0) + tag * 2 : Math.max(0, ...bases);
    const by = all > 0 ? room / (all + 1) : 1;
    if (by >= 0.7) return { el, by };
    // One so long that it could not be read any more goes on in lines of its own.
    el.style.whiteSpace = "normal";
    return { el, by: room / (Math.max(...bases) + 1) };
  });
  smaller(formulas);
  const tables = () => [...root.querySelectorAll<HTMLElement>(".table > table")].map((el) => ({ el, by: Math.min(width, el.parentElement!.getBoundingClientRect().width) / el.getBoundingClientRect().width }));
  // The space in the cells stays, so once is not always enough.
  for (let i = 0; i < 3; i++) smaller(tables().map(({ el, by }) => ({ el, by: Math.max(by, 0.7) })));
  for (const { el, by } of tables()) {
    if (by >= 0.995) continue;
    el.style.cssText += ";table-layout:fixed;width:100%;font-size:8px";
    for (const cell of el.querySelectorAll<HTMLElement>("th,td")) cell.style.cssText += ";overflow-wrap:anywhere;padding:3px";
  }
}
