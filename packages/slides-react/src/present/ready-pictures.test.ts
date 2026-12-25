import type { Deck, Slide } from "@kasten-slides/wasm";
import { describe, expect, it, vi } from "vitest";

import { planOf } from "./plan.ts";
import { ReadyPictures, slidesNear } from "./ready-pictures.ts";

const slide = (id: string, backupOf?: string): Slide => ({ id, elements: [], ...(backupOf ? { backupOf } : {}) }) as unknown as Slide;
const deck = (slides: Slide[]): Deck => ({ slides, present: {} }) as unknown as Deck;

describe("the slides whose pictures are had ready", () => {
  it("are this one, the next two and the one before, each once", () => {
    const plan = planOf(deck(["a", "b", "c", "d", "e"].map((id) => slide(id))));
    expect(slidesNear(plan, { h: 1, v: 0, f: -1 }).map((one) => one.id)).toEqual(["b", "c", "d", "a"]);
    expect(slidesNear(plan, { h: 4, v: 0, f: -1 }).map((one) => one.id)).toEqual(["e", "d"]);
  });
});

describe("pictures kept decoded", () => {
  const maker = (decode: () => Promise<void>) => vi.fn(() => ({ src: "", decode }) as unknown as HTMLImageElement);

  it("decodes each once while it is wanted, and again after it was let go", () => {
    const decode = vi.fn(() => Promise.resolve());
    const make = maker(decode);
    const ready = new ReadyPictures(make);
    ready.want(["one", "two"]);
    ready.want(["two", "three"]);
    expect(decode).toHaveBeenCalledTimes(3);
    ready.want(["one", "two", "three"]);
    expect(make).toHaveBeenCalledTimes(4);
  });

  it("asks again for one that could not be read", async () => {
    const make = maker(() => Promise.reject(new Error("gone")));
    const ready = new ReadyPictures(make);
    ready.want(["one"]);
    await Promise.resolve();
    await Promise.resolve();
    ready.want(["one"]);
    expect(make).toHaveBeenCalledTimes(2);
  });
});
