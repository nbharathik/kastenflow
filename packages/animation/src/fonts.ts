// The letters of a frame. It is sealed and can fetch nothing, so it is handed the fonts of its theme: whichever of them the page
// around it has as `@font-face` rules, and of those only the files with signs the program can use.

import { findElement } from "./file/xml";

/** A font the frame needs and has no way to fetch. */
export interface FrameFont {
  family: string;
  weight: string;
  style?: string;
  /** The signs it has, as CSS writes them, when a family is split over files. */
  range?: string;
  data: ArrayBuffer;
}

/** Whether a font with this `unicode-range` has a sign of the text. */
export function covers(range: string | undefined, text: string): boolean {
  if (!range) return true;
  const parts = [...range.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)].map((m) => [parseInt(m[1]!, 16), parseInt(m[2] ?? m[1]!, 16)] as const);
  return [...new Set(text)].some((sign) => parts.some(([from, to]) => sign.codePointAt(0)! >= from && sign.codePointAt(0)! <= to));
}

const bare = (family: string): string => family.trim().replace(/^["']|["']$/g, "").replace(/ Variable$/, "");

function* facesOf(rules: CSSRuleList): Generator<CSSFontFaceRule> {
  for (const rule of rules) {
    if (rule instanceof CSSFontFaceRule) yield rule;
    else if ("cssRules" in rule) yield* facesOf(rule.cssRules as CSSRuleList);
  }
}

const files = new Map<string, Promise<ArrayBuffer | null>>();
const fetched = (url: string): Promise<ArrayBuffer | null> => {
  let file = files.get(url);
  if (!file) {
    file = fetch(url)
      .then((answer) => (answer.ok ? answer.arrayBuffer() : null))
      .catch(() => null);
    files.set(url, file);
  }
  return file;
};

/** The most letters a frame is given: a deck's own fonts can be large. */
const MOST = 6_000_000;

/** The fonts words need that are set in these families (each written as in CSS). One that cannot be had is left out: the computer's own
 * stands in. */
export async function fontsFor(lists: string[], text: string): Promise<FrameFont[]> {
  if (typeof document === "undefined" || typeof CSSFontFaceRule === "undefined") return [];
  const wanted = new Set(lists.flatMap((list) => list.split(",").map(bare)));
  const found: Promise<FrameFont | null>[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // A sheet from another place keeps its rules to itself.
    }
    for (const { style } of facesOf(rules)) {
      const family = bare(style.getPropertyValue("font-family"));
      const range = style.getPropertyValue("unicode-range") || undefined;
      const address = /url\(\s*(["']?)(.*?)\1\s*\)/.exec(style.getPropertyValue("src"))?.[2];
      if (!wanted.has(family) || !address || !covers(range, text)) continue;
      const url = new URL(address, sheet.href ?? document.baseURI).href;
      found.push(fetched(url).then((data) => data && { family, weight: style.getPropertyValue("font-weight") || "400", style: style.getPropertyValue("font-style") || "normal", range, data }));
    }
  }
  let size = 0;
  return (await Promise.all(found)).filter((font): font is FrameFont => font !== null && (size += font.data.byteLength) <= MOST);
}

const written = new WeakMap<ArrayBuffer, string>();
/** A font as an address that holds it whole. */
export function fontAddress(data: ArrayBuffer): string {
  let address = written.get(data);
  if (!address) {
    const bytes = new Uint8Array(data);
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    address = `url(data:font/woff2;base64,${btoa(text)})`;
    written.set(data, address);
  }
  return address;
}

/** The fonts of an SVG as a style sheet: one that is shown as a picture can use no others. */
export async function fontCss(svg: string): Promise<string> {
  if (!/<(?:text|foreignObject)\b/.test(svg)) return "";
  const lists = [...new Set([...svg.matchAll(/font-family="([^"]*)"/g)].map((m) => m[1]!.replace(/&quot;/g, "'")))];
  const fonts = await fontsFor(lists, svg);
  return fonts.map(({ family, weight, style, range, data }) => `@font-face{font-family:${JSON.stringify(family)};font-weight:${weight};font-style:${style ?? "normal"};src:${fontAddress(data)}${range ? `;unicode-range:${range}` : ""}}`).join("");
}

/** An SVG file with its letters in it, so it reads the same wherever it is shown. */
export async function withLetters(svg: string): Promise<string> {
  const css = await fontCss(svg);
  const root = css ? findElement(svg, "svg", (_, depth) => depth === 0) : null;
  return root ? `${svg.slice(0, root.innerTo)}<style>${css}</style>\n${svg.slice(root.innerTo)}` : svg;
}
