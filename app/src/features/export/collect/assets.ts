// The files an export takes along: each read once, named once, and made safe to leave the vault (an SVG loses whatever could run).

import { cleanSvg } from "../clean-svg";
import { measured, pictureType } from "../pictures";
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

export class Assets {
  readonly found = new Map<string, Asset>();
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
    this.found.set(path, await measured({ bytes, type, name: freeName(nameOf(path), this.names) }));
    return true;
  }

  /** Takes a picture along that was drawn for this export; answers the path that names it. */
  async drawn(asset: Asset): Promise<string> {
    const path = `drawn:${++this.made}`;
    this.found.set(path, await measured({ ...asset, name: freeName(asset.name, this.names) }));
    return path;
  }
}
