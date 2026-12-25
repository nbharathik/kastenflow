// The storyboard's slides as pictures, before any deck exists: a scratch deck in the chosen template makes each entry with the operation that will
// make the real one, so what is shown is what comes. A slide is kept by what it says, and only slides that are looked at are made.

import { DeckEngine, loadSlides, pageSizes } from "@kasten-slides/wasm";
import type { Deck, Slide, StoryEntry } from "@kasten-slides/wasm";
import { useEffect, useState } from "react";

import type { VaultClient } from "../../../../lib/vault/types";
import { MINE } from "../../../slides/TemplateGallery";
import { deckFromTemplate } from "../../../slides/templates";
import { useWorkspace } from "../../../workspace/store";
import { said } from "./model";
import { pieceOf } from "./words";

/** How many slides are kept drawn up. */
const MOST = 400;

export type Sizes = Record<string, [number, number]>;

/** What a slide shows: two entries that agree in this look the same. Notes and sources are not on it. */
const lookOf = ({ title, point, evidence, layout }: StoryEntry): string => JSON.stringify([title, point ?? "", evidence, layout ?? ""]);

/** The engine of a new deck in `template` (a built-in name, or `mine:` and a path) and `shape` (a page size's name; "" for the template's own). */
export async function engineFor(client: VaultClient, title: string, template: string, shape: string): Promise<DeckEngine> {
  await loadSlides();
  const own = template.startsWith(MINE);
  const engine = own ? DeckEngine.open(await deckFromTemplate(client, template.slice(MINE.length), title, false)) : DeckEngine.create(title, template);
  const size = pageSizes().find((one) => one.name === shape);
  if (size && (engine.deck.size.w !== size.w || engine.deck.size.h !== size.h)) engine.apply("set_page_size", { preset: size.name });
  return engine;
}

/** Draws entries as slides of one template. */
export class Pictures {
  /** The deck the slides are drawn in: its theme and size. */
  readonly deck: Deck;
  private readonly kept = new Map<string, Slide | null>();

  constructor(
    private readonly engine: DeckEngine,
    private readonly sizes: Sizes = {},
  ) {
    this.deck = engine.deck;
  }

  /** The slide of `entry`, the same object while it says the same; null when the template cannot make it. */
  slide(entry: StoryEntry): Slide | null {
    const shown = { ...entry, evidence: said(entry.evidence) };
    const look = lookOf(shown);
    const known = this.kept.get(look);
    if (known !== undefined) return known;
    let slide: Slide | null = null;
    try {
      this.engine.apply("add_storyboard_slides", { entries: [{ ...shown, notes: null, sources: [] }], sizes: this.sizes });
      slide = this.engine.deck.slides.at(-1) ?? null;
      this.engine.undo();
    } catch {
      // A template without this layout, say: the row shows its words without a picture, and making the deck says what is wrong.
    }
    this.kept.set(look, slide);
    if (this.kept.size > MOST) this.kept.delete(this.kept.keys().next().value as string);
    return slide;
  }

  dispose(): void {
    this.engine.dispose();
  }
}

/** The vault's pictures that the entries show. */
export const picturesIn = (entries: readonly StoryEntry[]): string[] => [
  ...new Set(entries.flatMap((entry) => (entry.media ? entry.evidence : [])).flatMap((block) => {
    const piece = pieceOf(block);
    return piece.kind === "picture" && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(piece.src) ? [piece.src] : [];
  })),
];

/** The sizes of these pictures in pixels, so they keep their shape on the slide. One that cannot be told is drawn at the engine's own. */
export async function sizesOf(client: VaultClient, paths: readonly string[]): Promise<Sizes> {
  const sizes: Sizes = {};
  await Promise.all(
    paths.map(async (path) => {
      try {
        const { width, height } = await client.asset(path);
        if (width && height) sizes[path] = [width, height];
      } catch {
        // Not a picture of the vault: making the deck says so.
      }
    }),
  );
  return sizes;
}

/** The pictures in a template and shape; null until they can be drawn, and for good when the template cannot be read (making the deck says why). */
export function usePictures(template: string, shape: string, paths: readonly string[]): Pictures | null {
  const client = useWorkspace((s) => s.client);
  const [pictures, setPictures] = useState<Pictures | null>(null);
  const named = paths.join("\n");
  useEffect(() => {
    if (!client) return;
    let live = true;
    let made: Pictures | null = null;
    const make = async () => {
      const [engine, sizes] = await Promise.all([engineFor(client, "Storyboard", template, shape), sizesOf(client, named === "" ? [] : named.split("\n"))]);
      made = new Pictures(engine, sizes);
      if (live) setPictures(made);
      else made.dispose();
    };
    // The words can still be worked on without pictures.
    make().catch(() => live && setPictures(null));
    return () => {
      live = false;
      made?.dispose();
      setPictures(null);
    };
  }, [client, template, shape, named]);
  return pictures;
}
