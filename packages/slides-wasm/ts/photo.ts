// Pictures on their way into a file: without the place, the time and the camera, and without the part that was cropped away.

import type { Crop } from "./generated/index.ts";
import { glue } from "./glue.ts";

/** The picture without what a camera or a program wrote into it; it still says which way up it is. Undefined when it cannot be read. */
export function plainPicture(bytes: Uint8Array): Uint8Array | undefined {
  return glue.plainPicture(bytes) ?? undefined;
}

/** What a crop leaves of a picture, the right way up, without the rest and without what a camera wrote. Undefined when it moves or cannot be read. */
export function cutPicture(bytes: Uint8Array, { left, top, right, bottom }: Crop): Uint8Array | undefined {
  return glue.cutPicture(bytes, left ?? 0, top ?? 0, right ?? 0, bottom ?? 0) ?? undefined;
}
