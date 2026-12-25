// The address an `<img>` shows a picture from that the window holds in memory.
// A drawing (SVG) can hold a script. In an `<img>` it never runs, but a person
// can open a picture in a tab of its own, and there a `blob:` address belongs
// to the origin of the page that made it. A `data:` address belongs to none.

import { base64Of } from "./base64";

const SVG = "image/svg+xml";

export const svgAddress = (svg: string | Uint8Array): string => `data:${SVG};base64,${base64Of(typeof svg === "string" ? new TextEncoder().encode(svg) : svg)}`;

export const pictureAddress = (bytes: Uint8Array, type: string): string => (type === SVG ? svgAddress(bytes) : URL.createObjectURL(new Blob([bytes as BlobPart], { type })));
