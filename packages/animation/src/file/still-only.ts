// The picture of an animation without its program, for whatever leaves the vault as a picture: a page of the web, a copied page, a
// document. Nobody who is handed a picture expects a program and the numbers it was given in it.

import { AnimationFault } from "./format";
import { findElement, XmlFault } from "./xml";

/** Where a program or its data stands. The last three are in the first, unless somebody moved them by hand. */
const HIDDEN = ["metadata", "kasten:animation", "kasten:settings", "kasten:code"];

/** The file with nothing in it but the picture and the words about it. Throws when it cannot be read, so nothing slips through. */
export function stillOnly(text: string): string {
  let out = text;
  try {
    for (;;) {
      const at = HIDDEN.map((name) => findElement(out, name)).find((found) => found !== null);
      // What somebody put aside in a comment is no picture either.
      if (!at) return out.replace(/<!--[\s\S]*?-->\n?/g, "");
      out = out.slice(0, at.start) + out.slice(out[at.end] === "\n" ? at.end + 1 : at.end);
    }
  } catch (error) {
    if (error instanceof XmlFault) throw new AnimationFault(`This file is not a readable picture. ${error.message}.`);
    throw error;
  }
}
