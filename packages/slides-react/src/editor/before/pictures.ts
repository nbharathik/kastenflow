// Whether a picture is there, and how many pixels it has. The browser is asked to show it, which it mostly has done already for the slides
// and the thumbnails, so nothing is read twice; only when it cannot is the host asked whether it holds the file.

import type { SlidesHost } from "../host.ts";
import { holds } from "../preflight/preflight.ts";

export interface PictureFact {
  there: boolean;
  width?: number;
  height?: number;
}

/** A picture that says nothing for this long is asked about another way. */
const LONG_MS = 8000;

function shown(address: string): Promise<{ width: number; height: number } | null> {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const picture = new Image();
    const timer = setTimeout(() => done(null), LONG_MS);
    const done = (size: { width: number; height: number } | null): void => {
      clearTimeout(timer);
      picture.onload = picture.onerror = null;
      resolve(size);
    };
    picture.onload = () => done({ width: picture.naturalWidth, height: picture.naturalHeight });
    picture.onerror = () => done(null);
    picture.src = address;
  });
}

/** `doubted`: the host no longer lists it, so it is asked before the browser, which may show it from memory. */
export async function lookAtPicture(host: SlidesHost, path: string, doubted: boolean): Promise<PictureFact> {
  if (doubted && (await holds(host, path)) === false) return { there: false };
  const address = host.imageUrl(path);
  const size = address === undefined ? null : await shown(address);
  if (size) return { there: true, ...(size.width >= 1 && size.height >= 1 ? size : {}) };
  return { there: (await holds(host, path)) !== false };
}
