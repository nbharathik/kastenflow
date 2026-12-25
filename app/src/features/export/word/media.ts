// The pictures of the file. Word knows PNG, JPEG and GIF; any other kind is drawn again as a PNG, and an SVG goes along beside its own,
// so it stays sharp at any size.

import { redrawn, sizeFromBytes } from "../pictures";
import type { Asset, ExportJob } from "../types";
import type { Links } from "./parts";
import { el } from "./xml";
import type { Part } from "./zip";

const ENDINGS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpeg", "image/gif": "gif" };
/** One pixel, and a twentieth of a point, in the unit Word's drawings are measured in. */
const PIXEL = 9525;
const TWIP = 635;
/** What Word leaves out or refuses in an SVG: words set as a web page, and colours that hang on the page round it. */
const BROWSER_ONLY = /<(?:\w+:)?foreignObject\b|var\(|light-dark\(|@(?:media|import|font-face)|<(?:\w+:)?switch\b/i;

interface Medium {
  file: string;
  svg: string | null;
  width: number;
  height: number;
}

/** Whether a photograph is stored on its side, and says so in a note that Word does not read. */
export function onItsSide(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const has = (at: number, count: number) => at >= 0 && at + count <= bytes.length;
  for (let at = 2; has(at, 4) && bytes[at] === 0xff && bytes[at + 1] !== 0xda; at += 2 + view.getUint16(at + 2)) {
    if (bytes[at + 1] !== 0xe1 || !has(at + 4, 14) || view.getUint32(at + 4) !== 0x45786966) continue;
    const tiff = at + 10;
    const little = view.getUint16(tiff) === 0x4949;
    const table = tiff + view.getUint32(tiff + 4, little);
    if (!has(table, 2)) return false;
    for (let i = 0; i < view.getUint16(table, little); i++) {
      const entry = table + 2 + i * 12;
      if (!has(entry, 12)) return false;
      if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little) > 1;
    }
    return false;
  }
  return false;
}

export class Media {
  readonly parts: Part[] = [];
  private readonly known = new Map<string, Medium>();
  private drawings = 0;

  /** Makes the pictures ready, one after another. One that cannot be read is left out, and its words stand in its place. */
  async take(assets: ReadonlyMap<string, Asset>, job: ExportJob): Promise<void> {
    let done = 0;
    for (const [path, asset] of assets) {
      job.signal?.throwIfAborted();
      job.progress?.({ doing: "Preparing the pictures", done: done++, total: assets.size });
      const plain = ENDINGS[asset.type] !== undefined && !(asset.type === "image/jpeg" && onItsSide(asset.bytes));
      const shown = plain ? asset : await redrawn(asset, asset.type === "image/jpeg" ? "image/jpeg" : "image/png");
      const size = shown?.width && shown.height ? { width: shown.width, height: shown.height } : shown && sizeFromBytes(shown.bytes, shown.type);
      if (!shown || !size || !(size.width > 0 && size.height > 0)) continue;
      const n = this.known.size + 1;
      const add = (ending: string, bytes: Uint8Array): string => {
        this.parts.push({ name: `word/media/image${n}.${ending}`, bytes });
        return `media/image${n}.${ending}`;
      };
      const svg = asset.type === "image/svg+xml" && !BROWSER_ONLY.test(new TextDecoder().decode(asset.bytes));
      this.known.set(path, { file: add(ENDINGS[shown.type]!, shown.bytes), svg: svg ? add("svg", asset.bytes) : null, ...size });
    }
  }

  has(path: string): boolean {
    return this.known.has(path);
  }

  /** The picture as a drawing in the line, no wider and no higher than the room there is (in twentieths of a point); null without one. */
  drawing(path: string, alt: string, scale: number, room: { width: number; height: number }, links: Links): string | null {
    const medium = this.known.get(path);
    if (!medium) return null;
    const wide = Math.min(medium.width * PIXEL, room.width * TWIP) * Math.min(Math.max(scale, 0.05), 1);
    const by = Math.min(wide / medium.width, (room.height * TWIP) / medium.height);
    const extent = { cx: Math.max(1, Math.round(medium.width * by)), cy: Math.max(1, Math.round(medium.height * by)) };
    const id = ++this.drawings;
    const svg = medium.svg
      ? el("a:extLst", null, el("a:ext", { uri: "{96DAC541-7B7A-43D3-8B79-37D633B846F1}" }, el("asvg:svgBlip", { "xmlns:asvg": "http://schemas.microsoft.com/office/drawing/2016/SVG/main", "r:embed": links.add("image", medium.svg) })))
      : "";
    const picture = el(
      "pic:pic",
      null,
      el("pic:nvPicPr", null, el("pic:cNvPr", { id, name: `Picture ${id}`, descr: alt }) + el("pic:cNvPicPr", null, el("a:picLocks", { noChangeAspect: 1 }))) +
        el("pic:blipFill", null, el("a:blip", { "r:embed": links.add("image", medium.file) }, svg) + "<a:stretch><a:fillRect/></a:stretch>") +
        el("pic:spPr", null, `<a:xfrm><a:off x="0" y="0"/>${el("a:ext", extent)}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`),
    );
    const inline = el("wp:extent", extent) + el("wp:docPr", { id, name: `Picture ${id}`, descr: alt }) + '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' + el("a:graphic", null, el("a:graphicData", { uri: "http://schemas.openxmlformats.org/drawingml/2006/picture" }, picture));
    return el("w:r", null, el("w:drawing", null, el("wp:inline", { distT: 0, distB: 0, distL: 0, distR: 0 }, inline)));
  }
}
