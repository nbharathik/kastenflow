// The app's own font for an exported page, as data: only the cuts and scripts its text uses, so an English page carries one file.

import { fontUrl, readFont } from "@kasten-slides/react/export-kit";

interface Face {
  italic: boolean;
  /** The characters it holds, as pairs of first and last. */
  holds: [number, number][];
  url: string;
  range: string;
}

/** `U+0000-00FF,U+0131` as pairs of numbers. */
export function rangesOf(range: string): [number, number][] {
  return [...range.matchAll(/U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/gi)].map((m) => [parseInt(m[1]!.replace(/\?/g, "0"), 16), parseInt(m[2] ?? m[1]!.replace(/\?/g, "F"), 16)]);
}

const FAMILY = "Inter Variable";

function facesIn(sheets: ArrayLike<CSSStyleSheet>): Face[] {
  const out: Face[] = [];
  const walk = (rules: CSSRuleList, base: string): void => {
    for (const rule of Array.from(rules)) {
      if ("style" in rule && rule.cssText.startsWith("@font-face")) {
        const style = (rule as CSSFontFaceRule).style;
        if (style.getPropertyValue("font-family").replace(/["']/g, "").trim() !== FAMILY) continue;
        const url = fontUrl(style.getPropertyValue("src") || /\bsrc:\s*([^;}]*)/.exec(rule.cssText)?.[1] || "");
        const range = style.getPropertyValue("unicode-range");
        if (url) out.push({ italic: style.getPropertyValue("font-style") === "italic", holds: rangesOf(range), range, url: new URL(url, base).href });
      } else if ("cssRules" in rule && rule.cssRules) walk(rule.cssRules as CSSRuleList, base);
    }
  };
  for (const sheet of Array.from(sheets)) {
    try {
      walk(sheet.cssRules, sheet.href ?? document.baseURI);
    } catch {
      // A style sheet from another origin cannot be read, and holds none of the app's fonts.
    }
  }
  return out;
}

/** `@font-face` rules for the text of `html`; "" where the app's fonts cannot be read, and the reader's own stand in. */
export async function fontCss(html: string): Promise<string> {
  const text = html.replace(/<[^>]*>/g, "").replace(/\s+/g, "");
  const points = [...new Set(text)].map((c) => c.codePointAt(0)!);
  const slanted = /<em>|cm-code-comment/.test(html);
  const faces = facesIn(document.styleSheets).filter((face) => (slanted || !face.italic) && (face.holds.length === 0 || points.some((p) => face.holds.some(([from, to]) => p >= from && p <= to))));
  const data = await Promise.all(faces.map((face) => readFont(face.url)));
  return faces
    .flatMap((face, i) => (data[i] ? [`@font-face{font-family:"${FAMILY}";font-style:${face.italic ? "italic" : "normal"};font-weight:100 900;src:url("${data[i]}") format("woff2")${face.range ? `;unicode-range:${face.range}` : ""}}`] : []))
    .join("\n");
}
