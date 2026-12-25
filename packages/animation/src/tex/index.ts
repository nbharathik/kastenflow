// Formulas as drawings. KaTeX lays a formula out in the app, which has it anyway; its signs are then turned into outlines and given
// to the frame. So the frame needs no library and no font, a formula can be drawn line by line, and it looks the same in the still.

import "katex/dist/katex.min.css";

import katex from "katex";
import ams from "katex/dist/fonts/KaTeX_AMS-Regular.ttf?url";
import calBold from "katex/dist/fonts/KaTeX_Caligraphic-Bold.ttf?url";
import cal from "katex/dist/fonts/KaTeX_Caligraphic-Regular.ttf?url";
import frakBold from "katex/dist/fonts/KaTeX_Fraktur-Bold.ttf?url";
import frak from "katex/dist/fonts/KaTeX_Fraktur-Regular.ttf?url";
import mainBold from "katex/dist/fonts/KaTeX_Main-Bold.ttf?url";
import mainBoldItalic from "katex/dist/fonts/KaTeX_Main-BoldItalic.ttf?url";
import mainItalic from "katex/dist/fonts/KaTeX_Main-Italic.ttf?url";
import main from "katex/dist/fonts/KaTeX_Main-Regular.ttf?url";
import mathBoldItalic from "katex/dist/fonts/KaTeX_Math-BoldItalic.ttf?url";
import math from "katex/dist/fonts/KaTeX_Math-Italic.ttf?url";
import sansBold from "katex/dist/fonts/KaTeX_SansSerif-Bold.ttf?url";
import sansItalic from "katex/dist/fonts/KaTeX_SansSerif-Italic.ttf?url";
import sans from "katex/dist/fonts/KaTeX_SansSerif-Regular.ttf?url";
import script from "katex/dist/fonts/KaTeX_Script-Regular.ttf?url";
import size1 from "katex/dist/fonts/KaTeX_Size1-Regular.ttf?url";
import size2 from "katex/dist/fonts/KaTeX_Size2-Regular.ttf?url";
import size3 from "katex/dist/fonts/KaTeX_Size3-Regular.ttf?url";
import size4 from "katex/dist/fonts/KaTeX_Size4-Regular.ttf?url";
import mono from "katex/dist/fonts/KaTeX_Typewriter-Regular.ttf?url";

import { hasMathMacros, mathMacros } from "../maths";
import { type Font, readFont } from "./ttf";

/** A formula as outlines, in thousandths of an em, from its top left corner. */
export interface Formula {
  w: number;
  h: number;
  parts: FormulaPart[];
}
export interface FormulaPart {
  d: string;
  /** Where the part stands. A stretched sign has a window of its own that cuts it off. */
  at: [number, number];
  scale?: number;
  window?: { w: number; h: number; view: string; ratio: string };
  color?: string;
}

/** Family, bold and italic, as they are named in KaTeX's own style sheet. */
const FILES: Record<string, string> = {
  "KaTeX_AMS": ams,
  "KaTeX_Caligraphic b": calBold,
  "KaTeX_Caligraphic": cal,
  "KaTeX_Fraktur b": frakBold,
  "KaTeX_Fraktur": frak,
  "KaTeX_Main b": mainBold,
  "KaTeX_Main bi": mainBoldItalic,
  "KaTeX_Main i": mainItalic,
  "KaTeX_Main": main,
  "KaTeX_Math bi": mathBoldItalic,
  "KaTeX_Math i": math,
  "KaTeX_SansSerif b": sansBold,
  "KaTeX_SansSerif i": sansItalic,
  "KaTeX_SansSerif": sans,
  "KaTeX_Script": script,
  "KaTeX_Size1": size1,
  "KaTeX_Size2": size2,
  "KaTeX_Size3": size3,
  "KaTeX_Size4": size4,
  "KaTeX_Typewriter": mono,
};

const fonts = new Map<string, Promise<Font | null>>();
const fontFor = (style: CSSStyleDeclaration): Promise<Font | null> => {
  const family = style.fontFamily.split(",").map((f) => f.trim().replace(/["']/g, "")).find((f) => f.startsWith("KaTeX")) ?? "KaTeX_Main";
  const look = `${Number(style.fontWeight) >= 600 || style.fontWeight === "bold" ? "b" : ""}${style.fontStyle === "italic" ? "i" : ""}`;
  const url = FILES[look ? `${family} ${look}` : family] ?? FILES[family] ?? FILES[`${family} i`] ?? main;
  if (!fonts.has(url)) {
    fonts.set(
      url,
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then(readFont)
        .catch(() => null),
    );
  }
  return fonts.get(url)!;
};

/** Large, so that a pixel is a thousandth of an em and rounding is not seen. */
const SIZE = 1000;

async function drawFormula(tex: string): Promise<Formula | null> {
  const holder = document.createElement("div");
  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;width:max-content;font-size:${SIZE}px;line-height:1.2;color:rgb(1,2,3);contain:strict;overflow:hidden`;
  holder.style.contain = "layout style";
  const inner = document.createElement("div");
  inner.style.cssText = "display:inline-block;white-space:nowrap";
  holder.style.width = "0";
  holder.style.height = "0";
  holder.appendChild(inner);
  const draw = (macros: Record<string, string>): boolean => {
    try {
      katex.render(tex, inner, { displayMode: true, throwOnError: true, output: "html", strict: "ignore", trust: false, maxSize: 50, maxExpand: 500, macros });
      return true;
    } catch {
      return false;
    }
  };
  // A formula that defines for itself what the person's commands define too is drawn without them.
  if (!draw(mathMacros()) && !(hasMathMacros() && draw({}))) return null;
  // KaTeX sets its own size (1.21 em) and a margin round a formula that stands alone: here an em is an em.
  for (const node of inner.querySelectorAll<HTMLElement>(".katex, .katex-display")) node.style.cssText += ";font-size:1em;margin:0;text-align:left";
  document.body.appendChild(holder);
  try {
    // The style sheet's fonts load when they are first used; the places are right only once they have.
    const wanted = new Set([...inner.querySelectorAll<HTMLElement>("*")].map((n) => getComputedStyle(n)).map((s) => `${s.fontStyle} ${s.fontWeight} 20px ${s.fontFamily}`));
    await Promise.race([Promise.allSettled([...wanted].map((f) => document.fonts.load(f, "x"))), new Promise((done) => setTimeout(done, 4000))]);
    const root = inner.querySelector(".katex-html") ?? inner;
    const base = root.getBoundingClientRect();
    const parts: FormulaPart[] = [];
    const colourOf = (style: CSSStyleDeclaration): { color?: string } => (style.color === "rgb(1, 2, 3)" ? {} : { color: style.color });
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === 3) {
        const parent = node.parentElement!;
        const style = getComputedStyle(parent);
        const font = await fontFor(style);
        if (!font) return null;
        const size = Number.parseFloat(style.fontSize);
        const words = node.textContent ?? "";
        for (let i = 0; i < words.length; ) {
          const code = words.codePointAt(i)!;
          const step = code > 0xffff ? 2 : 1;
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + step);
          i += step;
          const d = font.path(code);
          if (!d) continue;
          const r = range.getBoundingClientRect();
          parts.push({ d, at: [r.left - base.left, r.top - base.top + (font.ascent * size) / font.em], ...(size !== font.em && { scale: size / font.em }), ...colourOf(style) });
        }
        continue;
      }
      const element = node as Element;
      if (element.localName === "svg") {
        const path = element.querySelector("path");
        const r = element.getBoundingClientRect();
        // The part of it that is in sight: a stretched sign is far wider than its place.
        const hold = element.parentElement!.getBoundingClientRect();
        const [left, right] = [Math.max(r.left, hold.left), Math.min(r.right, hold.right)];
        if (path && right > left) {
          parts.push({
            d: path.getAttribute("d") ?? "",
            at: [r.left - base.left, r.top - base.top],
            window: { w: r.width, h: r.height, view: element.getAttribute("viewBox") ?? `0 0 ${r.width} ${r.height}`, ratio: element.getAttribute("preserveAspectRatio") ?? "xMidYMid meet" },
            ...colourOf(getComputedStyle(element)),
          });
        }
        continue;
      }
      if (element.namespaceURI?.endsWith("svg")) continue;
      const style = getComputedStyle(element);
      const r = element.getBoundingClientRect();
      const bar = (x: number, y: number, w: number, h: number) => w > 0 && h > 0 && parts.push({ d: `M0 0H${round(w)}V${round(h)}H0Z`, at: [x - base.left, y - base.top], ...colourOf(style) });
      const wide = (side: string) => (style.getPropertyValue(`border-${side}-style`) === "none" ? 0 : Number.parseFloat(style.getPropertyValue(`border-${side}-width`)) || 0);
      const [t, b, l, right] = [wide("top"), wide("bottom"), wide("left"), wide("right")];
      if (t) bar(r.left, r.top, r.width, t);
      if (b) bar(r.left, r.bottom - b, r.width, b);
      if (l) bar(r.left, r.top, l, r.height);
      if (right) bar(r.right - right, r.top, right, r.height);
    }
    // The box of the signs: what the formula is measured and placed by.
    let [top, bottom] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const box of root.querySelectorAll(".base")) {
      const r = box.getBoundingClientRect();
      top = Math.min(top, r.top - base.top);
      bottom = Math.max(bottom, r.bottom - base.top);
    }
    if (!Number.isFinite(top)) [top, bottom] = [0, base.height];
    const width = [...root.querySelectorAll(".base")].reduce((far, n) => Math.max(far, n.getBoundingClientRect().right - base.left), 0) || base.width;
    for (const part of parts) part.at = [round(part.at[0]), round(part.at[1] - top)];
    return { w: width / SIZE, h: (bottom - top) / SIZE, parts };
  } finally {
    holder.remove();
  }
}
const round = (n: number): number => Math.round(n * 10) / 10;

const kept = new Map<string, Promise<Formula | null>>();
/** The outlines of a formula, or null when KaTeX cannot read it. Each is worked out once. */
export function formula(tex: string): Promise<Formula | null> {
  if (!kept.has(tex)) {
    if (kept.size > 1000) kept.clear();
    kept.set(tex, drawFormula(tex).catch(() => null));
  }
  return kept.get(tex)!;
}
