// The files an export takes along: each read once, named once, and made safe to leave the vault (an SVG loses whatever could run, a
// photograph the place, the time and the camera).

import { cleanSvg } from "../clean-svg";
import { measured, pictureType, redrawn } from "../pictures";
import type { Asset } from "../types";

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** A name nobody in `taken` has: `map.png`, `map-2.png`. */
export function freeName(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 1; ; n++) {
    const tried = n === 1 ? name : `${stem}-${n}${ext}`;
    // Two names that differ only in their capitals are one file on Windows and on a Mac.
    if (taken.has(tried.toLowerCase())) continue;
    taken.add(tried.toLowerCase());
    return tried;
  }
}

/** Kinds that hold what a camera or a program wrote. */
const TELLING = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"]);

/** The picture without what was written into it; one that cannot be cleaned is drawn again. Null when neither can be done. */
async function plain(bytes: Uint8Array, type: string, name: string): Promise<Asset | null> {
  try {
    // Loaded with the first picture: most pages have none.
    const { loadSlides, plainPicture } = await import("@kasten-slides/wasm");
    await loadSlides();
    const out = plainPicture(bytes);
    // One that had to be drawn again is a PNG now, whatever it was.
    const png = type !== "image/png" && out?.[0] === 0x89;
    if (out) return png ? { bytes: out, type: "image/png", name: name.replace(/\.[^.]+$/, ".png") } : { bytes: out, type, name };
  } catch {
    // Drawn again below.
  }
  return measured({ bytes, type, name }).then((asset) => redrawn(asset)).catch(() => null);
}

export class Assets {
  readonly found = new Map<string, Asset>();
  /** Pictures that could only be taken along as they are, by name: they may still say where they were taken. */
  readonly untold = new Set<string>();
  private readonly names = new Set<string>();
  private readonly reading = new Map<string, Promise<boolean>>();
  private made = 0;

  constructor(private readonly read: (path: string) => Promise<Uint8Array | undefined>) {}

  /** Takes the picture at `path` along; false when it is none or cannot be read. */
  picture(path: string): Promise<boolean> {
    let one = this.reading.get(path);
    if (!one) {
      one = this.load(path);
      this.reading.set(path, one);
    }
    return one;
  }

  private async load(path: string): Promise<boolean> {
    const type = pictureType(path);
    if (!type) return false;
    let bytes: Uint8Array | undefined;
    try {
      bytes = await this.read(path);
    } catch {
      // Said by the caller, once for every page that shows it.
      return false;
    }
    if (!bytes || bytes.length === 0) return false;
    if (type === "image/svg+xml") bytes = new TextEncoder().encode(cleanSvg(new TextDecoder().decode(bytes)));
    let asset: Asset = { bytes, type, name: nameOf(path) };
    if (TELLING.has(type)) {
      const made = await plain(bytes, type, asset.name);
      if (made) asset = made;
      else this.untold.add(nameOf(path));
    }
    this.found.set(path, await measured({ ...asset, name: freeName(asset.name, this.names) }));
    return true;
  }

  /** Takes a picture along that was drawn for this export; answers the path that names it. */
  async drawn(asset: Asset): Promise<string> {
    const path = `drawn:${++this.made}`;
    this.found.set(path, await measured({ ...asset, name: freeName(asset.name, this.names) }));
    return path;
  }
}
