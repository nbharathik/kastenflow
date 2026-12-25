// Putting a gallery image on the shown slide (a double click in the drawer, or a
// drop). Placing is one step of undo; a picture that comes from a paper then
// cites it, which is a second step (see `citeImage`).

import { isAnimationPath } from "../../animation/use.ts";
import { citeImage } from "../citations/cite-image.ts";
import type { HostImage } from "../host.ts";
import type { EditorSession } from "../session/session.ts";
import { type Picture, insertPictures } from "./pictures.ts";

/** What is assumed of a picture whose size nobody knows and that cannot be loaded. */
export const FALLBACK_SIZE = { w: 640, h: 400 };

/** How long a picture is given to load when its size has to be measured. */
const MEASURE_MS = 4000;

/** The size of a picture by loading it; null when it cannot be told. */
export function measure(url: string): Promise<{ w: number; h: number } | null> {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const picture = new Image();
    const done = (size: { w: number; h: number } | null) => {
      window.clearTimeout(timer);
      picture.onload = picture.onerror = null;
      resolve(size);
    };
    const timer = window.setTimeout(() => done(null), MEASURE_MS);
    picture.onload = () => done(picture.naturalWidth >= 1 && picture.naturalHeight >= 1 ? { w: picture.naturalWidth, h: picture.naturalHeight } : null);
    picture.onerror = () => done(null);
    picture.src = url;
  });
}

/** How many pixels wide and high the picture is: the host's account, else by loading it. */
export async function naturalSize(session: EditorSession, image: HostImage): Promise<{ w: number; h: number }> {
  if (image.width && image.height) return { w: image.width, h: image.height };
  const url = session.host.imageUrl(image.path);
  return (url ? await measure(url) : null) ?? FALLBACK_SIZE;
}

/** The alt text a placed picture starts with: its caption's first line, else its name without the extension. */
export function altOf(image: HostImage): string {
  const caption = image.caption?.split("\n")[0]?.trim();
  if (caption) return caption.length > 140 ? `${caption.slice(0, 139)}…` : caption;
  return image.name.replace(/\.[^.]+$/, "");
}

/** The picture as `insertPictures` takes it. */
async function pictureOf(session: EditorSession, image: HostImage): Promise<Picture> {
  const picture = { path: image.path, size: await naturalSize(session, image), alt: altOf(image) };
  return isAnimationPath(image.path) ? (await import("../animation/insert.ts")).asAnimation(session, picture) : picture;
}

/**
 * Adds the picture to the shown slide, in the empty slot or the free place `placement.ts` gives it, or with its middle at `at` (a drop).
 * Resolves to the id of the element that holds it.
 */
export async function insertImage(session: EditorSession, image: HostImage, at?: { x: number; y: number }): Promise<string | undefined> {
  const [id] = insertPictures(session, [await pictureOf(session, image)], at);
  if (id) citeImage(session, image);
  return id;
}
