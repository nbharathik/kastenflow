// The fonts of the paper. The browser lays the text out with the very files that go into the PDF, so every word is as wide on paper as
// it was measured. Only the cuts and scripts a page uses are fetched.

import { pdfFaces, type Face, type PdfDocument, type TextFont } from "@kasten-slides/react/export-kit";

/** For arrows, checks and signs of mathematics that the text font has not: KaTeX's have them. */
export const SIGNS = "Paper Signs";
const SIGN_FAMILIES = ["KaTeX_Main", "KaTeX_AMS"];
const SIGN = /[\u2190-\u22ff\u2300-\u23ff\u25a0-\u26ff\u2713\u2717\u2720\u27e8-\u27ff\u2a00-\u2aff]/;

/** Which characters the files of a face are for, in their order. */
const SCRIPTS = [/[^]/, /[\u0100-\u02ff\u1d00-\u1eff\u2010-\u2c7f\ua720-\ua7ff]/, /[\u0370-\u03ff]/, /[\u0400-\u045f\u0490-\u04b1\u2116]/, /[\u2de0-\u2dff\u0460-\u052f\u1c80-\u1c8f\u20b4\ua640-\ua69f]/, /[\u0100-\u01b0\u1ea0-\u1ef9\u20ab]/];

export interface Cut {
  family: string;
  weight: number;
  italic: boolean;
}

/** The families a browser was asked for, in order, as far as the paper has them. */
export const familiesOf = (css: string): string[] => css.split(",").map((name) => name.trim().replace(/^["']|["']$/g, ""));

/** The face a browser picks for a weight: the rule of CSS. */
export function nearest(faces: readonly Face[], { family, weight, italic }: Cut): Face | null {
  const own = faces.filter((face) => face.family === family);
  const slanted = own.filter((face) => face.italic === italic);
  const list = [...(slanted.length > 0 ? slanted : own)].sort((a, b) => a.weight - b.weight);
  const below = list.filter((face) => face.weight <= weight).reverse();
  const above = list.filter((face) => face.weight > weight);
  if (weight >= 400 && weight <= 500) return list.find((face) => face.weight >= weight && face.weight <= 500) ?? below[0] ?? above[0] ?? null;
  const exact = list.find((face) => face.weight === weight);
  return exact ?? (weight < 400 ? (below[0] ?? above[0]) : (above[0] ?? below[0])) ?? null;
}

/** Characters as a font rule names them. */
function rangeOf(characters: readonly number[]): string {
  const sorted = [...characters].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const c of sorted) {
    const run = runs.at(-1);
    if (run && c === run[1] + 1) run[1] = c;
    else runs.push([c, c]);
  }
  return runs.map(([from, to]) => `U+${from.toString(16)}${to > from ? `-${to.toString(16)}` : ""}`).join(",");
}

async function fetched(url: string): Promise<Uint8Array | null> {
  try {
    const answer = await fetch(url);
    return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null;
  } catch {
    // Without its font the text is drawn by the browser, with the words over it.
    return null;
  }
}

export class Fonts {
  private faces: readonly Face[] = [];
  /** The files of each face that were fetched, by the face's first file. */
  private loaded = new Map<string, { done: Set<number>; fonts: TextFont[]; has: Set<number> }>();
  private signs: TextFont[] = [];
  private signFiles = new Set<string>();
  private chains = new Map<string, TextFont[]>();
  private picks = new Map<TextFont[], Map<string, TextFont | null>>();

  constructor(
    private readonly pdf: PdfDocument,
    private readonly page: Document,
  ) {}

  /** Fetches what the text needs: each cut, and the characters it is used for. */
  async prepare(needs: readonly { cut: Cut; text: Set<string> }[]): Promise<void> {
    if (this.faces.length === 0) this.faces = await pdfFaces();
    const wanted = new Map<Face, Set<string>>();
    for (const { cut, text } of needs) {
      const face = nearest(this.faces, cut);
      if (!face) continue;
      const all = wanted.get(face) ?? new Set();
      for (const c of text) all.add(c);
      wanted.set(face, all);
    }
    const missing = new Set<string>();
    await Promise.all(
      [...wanted].map(async ([face, text]) => {
        const left = await this.load(face, text);
        if (!face.family.startsWith("KaTeX")) for (const c of left) if (SIGN.test(c)) missing.add(c);
      }),
    );
    for (const family of SIGN_FAMILIES) if (missing.size > 0) await this.loadSigns(family);
    this.chains.clear();
  }

  private async load(face: Face, text: Set<string>): Promise<string[]> {
    const key = face.files[0]!;
    const own = this.loaded.get(key) ?? { done: new Set<number>(), fonts: [], has: new Set<number>() };
    this.loaded.set(key, own);
    const left = () => [...text].filter((c) => !own.has.has(c.codePointAt(0)!));
    for (const [i, url] of face.files.entries()) {
      if (own.done.has(i) || (i > 0 && !left().some((c) => SCRIPTS[i]!.test(c)))) continue;
      own.done.add(i);
      const bytes = await fetched(url);
      const font = bytes && (await this.pdf.font(bytes, `${face.family}-${face.weight}${face.italic ? "-Italic" : ""}`));
      if (!font) continue;
      // A character two files have belongs to the first of them, for the browser as for the PDF.
      const holds = [...font.file.cmap.keys()].filter((c) => !own.has.has(c));
      if (!(await this.show(face.family, bytes, holds, face))) continue;
      for (const c of holds) own.has.add(c);
      own.fonts.push(font);
    }
    return left();
  }

  private async loadSigns(family: string): Promise<void> {
    const face = nearest(this.faces, { family, weight: 400, italic: false });
    if (!face || this.signFiles.has(family)) return;
    this.signFiles.add(family);
    const bytes = await fetched(face.files[0]!);
    const font = bytes && (await this.pdf.font(bytes, face.family));
    const holds = font ? [...font.file.cmap.keys()].filter((c) => SIGN.test(String.fromCodePoint(c)) && !this.signs.some((s) => s.has(c))) : [];
    if (font && (await this.show(SIGNS, bytes, holds, face))) this.signs.push(font);
  }

  /** Gives the file to the page that is laid out. */
  private async show(family: string, bytes: Uint8Array, holds: readonly number[], face: Face): Promise<boolean> {
    try {
      const Maker = (this.page.defaultView as unknown as { FontFace: typeof FontFace }).FontFace;
      const made = new Maker(family, bytes.slice().buffer, { weight: String(face.weight), style: face.italic ? "italic" : "normal", ...(family.startsWith("KaTeX") ? {} : { unicodeRange: rangeOf(holds) }) });
      await made.load();
      this.page.fonts.add(made);
      return true;
    } catch {
      // A file the browser does not take is not measured with, so it may not be written with either.
      return false;
    }
  }

  /** The fonts for text in these families, first choice first. */
  chain(css: string, weight: number, italic: boolean): TextFont[] {
    const key = `${css}|${weight}|${italic}`;
    let chain = this.chains.get(key);
    if (!chain) {
      chain = familiesOf(css).flatMap((family) => {
        if (family === SIGNS) return this.signs;
        const face = nearest(this.faces, { family, weight, italic });
        return (face && this.loaded.get(face.files[0]!)?.fonts) ?? [];
      });
      this.chains.set(key, chain);
    }
    return chain;
  }

  /** The font of a chain that has a character; null when the browser drew it with one of the computer's. */
  pick(chain: TextFont[], character: string): TextFont | null {
    let known = this.picks.get(chain);
    if (!known) this.picks.set(chain, (known = new Map()));
    let font = known.get(character);
    if (font === undefined) {
      const code = character.codePointAt(0)!;
      const signs = (one: TextFont) => !this.signs.includes(one) || SIGN.test(character);
      font = chain.find((one) => one.has(code) && signs(one)) ?? null;
      known.set(character, font);
    }
    return font;
  }
}
