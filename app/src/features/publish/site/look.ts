// The files every page of the site shares: one style sheet, and Inter with
// its licence. Their names never change, so that a page sent long ago finds
// the look of today.

import facesCss from "../../../fonts.css?raw";
import licence from "../../../assets/fonts/inter/LICENSE-inter.txt?raw";
import { COVERS } from "../../pages/page/covers";
import type { SiteFile } from "../types";
import { base64 } from "./pictures";
import paletteCss from "./palette.css?raw";
import pageCss from "./style.css?raw";

const FONTS = import.meta.glob<string>("../../../assets/fonts/inter/*.woff2", { query: "?url", import: "default", eager: true });

const nameOf = (path: string) => path.split("/").pop()!;

/** Rules a stylesheet cannot write short: a column's share of its row, and the covers a page can have. */
const made = [
  ...Array.from({ length: 19 }, (_, i) => `.share-${(i + 1) * 5} { flex-grow: ${(i + 1) * 5}; }`),
  ...COVERS.map((cover) => `.cover-${cover.id} { background: ${cover.css}; }`),
].join("\n");

const style = `${paletteCss}\n${pageCss}\n${made}\n`;

async function bytesOf(url: string): Promise<Uint8Array> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error("The font of the published pages could not be read");
  return new Uint8Array(await answer.arrayBuffer());
}

export interface Look {
  files: SiteFile[];
  /** The whole style in one text, with the fonts most pages need inside it. */
  inline: string;
}

let known: Promise<Look> | null = null;

async function read(): Promise<Look> {
  const fonts = await Promise.all(Object.entries(FONTS).map(async ([path, url]) => ({ name: nameOf(path), data: base64(await bytesOf(url)) })));
  const faces = facesCss.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  const sheet = `${faces.replace(/url\([^)]*\/([\w-]+\.woff2)\)/g, "url($1)")}\n\n${style}`;
  // The preview has the two faces nearly every page is drawn with; for other scripts the system's font stands in.
  const latin = new Map(fonts.filter((f) => /-latin-wght-/.test(f.name)).map((f) => [f.name, f.data]));
  const inside = faces
    .split(/(?=@font-face)/)
    .flatMap((face) => {
      const data = latin.get(/([\w-]+\.woff2)\)/.exec(face)?.[1] ?? "");
      return data ? [face.replace(/url\([^)]*\)/, `url(data:font/woff2;base64,${data})`)] : [];
    })
    .join("\n");
  return {
    files: [
      { path: "look/site.css", text: sheet },
      ...fonts.map((f) => ({ path: `look/${f.name}`, base64: f.data })),
      { path: "look/inter-license.txt", text: licence },
    ],
    inline: `${inside}\n${style}`,
  };
}

/** Read once; another try after one that failed. */
export function look(): Promise<Look> {
  known ??= read().catch((err: unknown) => {
    known = null;
    throw err;
  });
  return known;
}
