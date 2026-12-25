// A deck in a page: its slides as sharp pictures, two to a row, drawn by the same renderer as the deck's own picture export. Where this
// window cannot draw them, what the slides say.

import type { Block } from "@kastenflow/web-viewer/render";
import type { Deck, Slide } from "@kasten-slides/wasm";

import type { DeckFile } from "../../../lib/vault/types";
import { fileStem } from "../names";
import { redrawn } from "../pictures";
import type { Asset, Still } from "../types";
import { bold, bullets, counted, line, missing, rowsOf, said, words } from "./parts";
import type { StillContext, Thing } from "./registry";

/** The slides shown at most; how many more there are is said after them. */
const MOST = 12;
const SCALE = 2;
/** A slide's picture larger than this (photographs, mostly) is kept as a JPEG. */
const HEAVY = 700_000;

async function drawSlides(deck: Deck, slides: readonly Slide[], ctx: StillContext, name: string): Promise<(Asset | null)[]> {
  const [{ slidePictures }, { setReferences }] = await Promise.all([import("@kasten-slides/react/render-host"), import("@kasten-slides/wasm")]);
  // Citations read as the vault's bibliography says; without one they read as their keys.
  if (JSON.stringify(deck).includes('"citation"')) setReferences(await ctx.client.references().catch(() => null));
  const read = (path: string) => ctx.client.readAsset(path).catch(() => undefined);
  const out: (Asset | null)[] = [];
  for (const [i, slide] of slides.entries()) {
    ctx.signal?.throwIfAborted();
    try {
      const { pictures } = await slidePictures(deck, { scope: "current", scale: SCALE, steps: "final" }, { read, current: slide.id, signal: ctx.signal });
      const asset: Asset = { bytes: pictures[0]!.bytes, type: "image/png", name: `${name}-${i + 1}.png`, width: deck.size.w, height: deck.size.h, scale: SCALE };
      out.push((await redrawn(asset, asset.bytes.length > HEAVY ? "image/jpeg" : "image/png", SCALE, true)) ?? asset);
    } catch {
      ctx.signal?.throwIfAborted();
      // One slide that cannot be drawn stands as its words among the others.
      out.push(null);
    }
  }
  return out;
}

/** What each slide says, as a list: its title, and its other words under it. */
async function outline(slides: readonly Slide[]): Promise<Block[][]> {
  const { slideTitle, wordsOfElement } = await import("@kasten-slides/react/render-host");
  return slides.map((slide) => {
    const title = slideTitle(slide);
    const rest = slide.elements.flatMap((element) => wordsOfElement(element)).filter((text) => text.trim() && text.trim() !== title && text !== "Block");
    return [line([bold(title)]), ...(rest.length > 0 ? [bullets(rest.map((text) => [said(text)]))] : [])];
  });
}

export async function stillOf(thing: Thing, ctx: StillContext): Promise<Still> {
  const path = thing.target?.to === "file" ? thing.target.path : "";
  const called = (thing.target?.to === "file" ? thing.target.title : thing.label).replace(/\.deck$/, "");
  let file: DeckFile;
  try {
    file = await ctx.client.deck(path);
  } catch (err) {
    if (!(await ctx.client.decks()).some((d) => d.path === path)) return missing("deck", called);
    throw err;
  }
  const { DeckEngine, loadSlides } = await import("@kasten-slides/wasm");
  await loadSlides();
  const engine = DeckEngine.open(file.text);
  try {
    const deck = engine.deck;
    const title = deck.title || called;
    const all = deck.slides.filter((slide) => !slide.hidden);
    if (all.length === 0) return { title, description: deck.slides.length === 0 ? "A deck with no slides yet." : "A deck whose slides are all hidden." };
    const slides = all.slice(0, MOST);
    const description = `A deck of ${counted(all.length, "slide")}.`;
    const more = all.length > MOST ? [said(`And ${counted(all.length - MOST, "more slide")}.`)] : [];

    const pictures = await drawSlides(deck, slides, ctx, fileStem(title));
    const texts = await outline(slides);
    if (pictures.every((picture) => picture === null)) return { title, description, blocks: [bullets(texts), ...more] };

    const { slideTitle } = await import("@kasten-slides/react/render-host");
    const drawn = new Map<string, Asset>();
    const cells = pictures.map((picture, i): Block[] => {
      if (!picture) return texts[i]!;
      const key = `slide:${i}`;
      drawn.set(key, picture);
      const name = slideTitle(slides[i]!);
      const untitled = name === "Untitled slide";
      return [{ type: "figure", picture: { from: "vault", path: key }, alt: untitled ? `Slide ${i + 1}` : `Slide ${i + 1}: ${name}`, caption: untitled ? `Slide ${i + 1}` : `${i + 1}. ${name}`, scale: 1 }];
    });
    return { title, description, blocks: [line(words(description)), ...(cells.length > 3 ? rowsOf(cells, 2) : cells.flat()), ...more], drawn };
  } finally {
    engine.dispose();
  }
}
