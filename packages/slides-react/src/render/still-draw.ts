// Draws the still of an animation with the theme's colours and letters. It brings the animation package, so it comes with the first one.

import { readAnimation, stillWithFonts } from "@kasten-slides/animation";
import type { Theme } from "@kasten-slides/wasm";

import { lookOf } from "../animation/look.ts";
import { made, nameOf, readers } from "./animation-still.ts";

const making = new Map<string, Promise<string | null>>();
/** So many are kept; the oldest go first. */
const MOST = 120;

const textOf = (url: string): Promise<string> => readers.get(url)?.() ?? fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));

async function draw(name: string, url: string, theme: Theme, paper: string): Promise<string | null> {
  try {
    const still = await stillWithFonts(readAnimation(await textOf(url)), lookOf(theme, paper));
    if (made.size >= MOST) made.delete(made.keys().next().value as string);
    made.set(name, still);
    return still;
  } catch {
    // The file's own still is shown as it is.
    return null;
  }
}

/** Makes the still, once however many ask and however often. */
export function askStill(url: string, theme: Theme, paper: string): Promise<string | null> {
  const name = nameOf(url, theme, paper);
  const there = made.get(name);
  if (there !== undefined) return Promise.resolve(there);
  let on = making.get(name);
  if (!on) {
    on = draw(name, url, theme, paper).finally(() => making.delete(name));
    making.set(name, on);
  }
  return on;
}
