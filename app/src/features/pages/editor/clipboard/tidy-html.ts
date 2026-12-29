// HTML from other apps, put the way the page's own schema reads it: ticked
// boxes, formulas, the language of code, lists from word processors, tables.

import { BOX, isTick } from "./boxes";
import { officeLists } from "./lists";
import { plainTables } from "./tables";

/** Whether the HTML was copied from a page of Kasten (or another ProseMirror editor), which needs no tidying. */
export const isOwnHtml = (html: string): boolean => html.includes("data-pm-slice");

/** Names other apps have for a language, as the page's code blocks call it. */
const LANGUAGES: Record<string, string> = { typescriptreact: "tsx", javascriptreact: "jsx", shellscript: "bash", "source-shell": "bash", plaintext: "", text: "", none: "", "html-basic": "html", csharp: "cs" };

export const languageName = (name: string): string => LANGUAGES[name.toLowerCase()] ?? name.toLowerCase();

const LANGUAGE = /(?:^|\s)(?:highlight-(?:source|text)|language|lang)-([\w+#-]+)/i;

function languageOf(pre: Element): string {
  const from = [pre, pre.querySelector("code"), pre.parentElement, pre.parentElement?.parentElement];
  for (const el of from) {
    const name = LANGUAGE.exec(el?.getAttribute("class") ?? "")?.[1] ?? el?.getAttribute("data-lang");
    if (name) return languageName(name);
  }
  return "";
}

/** Code keeps its lines, however they were made, and its language. */
function codeBlocks(body: HTMLElement): void {
  const doc = body.ownerDocument;
  // A code editor copies its lines as boxes in one with its font.
  for (const box of body.querySelectorAll<HTMLElement>("div[style]")) {
    if (!/white-space:\s*pre/i.test(box.getAttribute("style")!) || !/mono|consolas|menlo|courier/i.test(box.getAttribute("style")!)) continue;
    const pre = doc.createElement("pre");
    pre.append(...box.childNodes);
    box.replaceWith(pre);
  }
  for (const pre of body.querySelectorAll("pre")) {
    if (pre.closest("[data-math-block]")) continue;
    const language = languageOf(pre);
    // A chat writes the language above its code, in the same box.
    const code = pre.querySelectorAll("code");
    const above = code.length === 1 ? pre.textContent!.replace(code[0]!.textContent!, "").trim() : null;
    if (above && languageName(above) === language) pre.replaceChildren(code[0]!);
    for (const br of pre.querySelectorAll("br")) br.replaceWith("\n");
    const lines = [...pre.children].filter((child) => child.localName === "div");
    const text = lines.length > 0 && lines.length === pre.children.length ? lines.map((line) => line.textContent!.replace(/\n$/, "")).join("\n") : pre.textContent!;
    const clean = doc.createElement("pre");
    if (language) clean.setAttribute("data-language", language);
    clean.textContent = text.replace(/\u00a0/g, " ").replace(/\n$/, "");
    pre.replaceWith(clean);
  }
}

/** Formulas drawn by KaTeX, MathJax or a wiki carry the TeX they were made from. */
function formulas(body: HTMLElement): void {
  const doc = body.ownerDocument;
  for (const note of body.querySelectorAll('annotation[encoding="application/x-tex"]')) {
    const tex = note.textContent!.trim();
    const math = note.closest("math");
    const block = note.closest(".katex-display") ?? (math?.getAttribute("display") === "block" ? math : null);
    const drawn = note.closest(".katex-display") ?? note.closest(".katex, .mwe-math-element, mjx-container") ?? math;
    if (!drawn || !tex || drawn.closest("[data-math]")) continue;
    const el = doc.createElement(block ? "div" : "span");
    if (block) el.append(Object.assign(doc.createElement("pre"), { textContent: tex }));
    el.setAttribute(block ? "data-math-block" : "data-math", block ? "" : tex);
    drawn.replaceWith(el);
  }
}

/** A to-do is an item with a box: a real one, or one that only says it is. */
function checkboxes(body: HTMLElement): void {
  for (const li of body.querySelectorAll("li")) {
    const box = [...li.querySelectorAll<HTMLElement>('input[type="checkbox"], [role="checkbox"]')].find((el) => el.closest("li") === li);
    const said = li.getAttribute("role") === "checkbox" || li.hasAttribute("aria-checked") ? li : box;
    if (!said || li.dataset.itemType === "task") continue;
    const ticked = said.localName === "input" ? said.hasAttribute("checked") : said.getAttribute("aria-checked") === "true";
    li.dataset.itemType = "task";
    li.dataset.checked = String(ticked);
    if (box) box.remove();
    // The picture of the box, in a document's list.
    else li.querySelector(":scope > img")?.remove();
  }
  // A box said in characters: `[x] milk` in an item of a list.
  for (const li of body.querySelectorAll("li")) {
    const words = li.dataset.itemType === "task" ? null : firstText(li);
    const said = words && BOX.exec(words.data);
    if (!said) continue;
    li.dataset.itemType = "task";
    li.dataset.checked = String(isTick(said[1]!));
    words.data = words.data.slice(said[0].length);
  }
}

/** The first words of an item itself, not of a list in it. */
function firstText(li: HTMLElement): Text | null {
  const walk = li.ownerDocument.createTreeWalker(li, NodeFilter.SHOW_TEXT);
  let text = walk.nextNode() as Text | null;
  while (text && !text.data.trim()) text = walk.nextNode() as Text | null;
  return text?.parentElement?.closest("li") === li ? text : null;
}

/** `html` from another app, ready for the page to read. */
export function tidyHtml(html: string): string {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  // A button, such as "Copy code", is no part of the text.
  for (const el of body.querySelectorAll("style, script, title, meta, link, template, noscript, button")) el.remove();
  // Word processors underline the words of a link by hand; the page does it by itself.
  for (const el of body.querySelectorAll<HTMLElement>('a[href] [style*="underline"]')) el.style.removeProperty("text-decoration");
  // Google Docs wraps everything in bold that is not bold.
  for (const wrap of body.querySelectorAll('b[id^="docs-internal-guid"]')) wrap.replaceWith(...wrap.childNodes);
  officeLists(body);
  formulas(body);
  codeBlocks(body);
  checkboxes(body);
  plainTables(body);
  return body.innerHTML;
}
