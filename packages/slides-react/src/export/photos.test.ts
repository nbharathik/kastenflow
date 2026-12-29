import type { Deck, Element, Slide } from "@kasten-slides/wasm";
import { beforeAll, describe, expect, it } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { loadEngine } from "../test/engine.ts";
import { exportHtml } from "./html.ts";
import { safePictures } from "./photos.ts";

beforeAll(loadEngine);

/** A photograph 32 pixels wide and 16 high, its left half blue and its right half red, with the camera in its EXIF block. */
const PHOTO = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQAAAQABAAD/4QA6RXhpZgAATU0AKgAAAAgAAQEPAAIAAAAXAAAAGgAAAABHUFMgNDguODU4NCBOIFBob25lIDEyAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAQACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDgqKKK/STjN2iiivx0/VT/2Q=="), (c) => c.charCodeAt(0));

const image = (id: string, extra: object = {}): Element => ({ type: "image", id, x: 0, y: 0, w: 100, h: 100, src: "assets/p.jpg", ...extra }) as unknown as Element;
const CROP = { left: 0.5, top: 0, right: 0, bottom: 0 };
const deckOf = (...elements: Element[]): Deck => ({ ...plainDeck([]).deck, title: "Photos", slides: [{ id: "s1", layout: "blank", elements } as Slide] });
const read = async (path: string) => (path === "assets/p.jpg" ? PHOTO : undefined);
const latin = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);
/** The width in a JPEG's frame. */
const widthOf = (bytes: Uint8Array) => {
  const at = bytes.findIndex((byte, i) => byte === 0xff && bytes[i + 1] === 0xc0);
  return (bytes[at + 7]! << 8) | bytes[at + 8]!;
};

describe("pictures that leave in a file", () => {
  it("have no place and no camera in them", async () => {
    expect(latin(PHOTO)).toContain("Phone 12");
    const safe = await safePictures(deckOf(image("i1")), read);
    const out = (await safe.read("assets/p.jpg"))!;
    expect(latin(out)).not.toContain("Phone 12");
    expect(widthOf(out)).toBe(32);
    expect(safe.warnings).toEqual([]);
  });

  it("hold only what a crop leaves, and are whole where they are shown whole", async () => {
    const group = { type: "group", id: "g", x: 0, y: 0, w: 1, h: 1, children: [image("i2", { crop: CROP })] } as unknown as Element;
    const safe = await safePictures(deckOf(image("i1"), group), read);
    const [whole, grouped] = safe.deck.slides[0]!.elements as unknown as [{ src: string }, { children: { src: string; crop?: unknown }[] }];
    const cut = grouped.children[0]!;
    expect(whole.src).toBe("assets/p.jpg");
    expect(cut.crop).toBeUndefined();
    expect(widthOf((await safe.read(cut.src))!)).toBe(16);
  });

  it("keep their crop when that is asked for, and when they cannot be cut, which is said", async () => {
    const deck = deckOf(image("i1", { crop: CROP }));
    expect((await safePictures(deck, read, false)).deck).toBe(deck);
    const drawing = await safePictures(deck, async () => new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"));
    expect(drawing.deck).toEqual(deck);
    expect(drawing.warnings[0]?.message).toContain("still in the file");
  });

  it("go into the web page that way", async () => {
    const page = async (options = {}) => {
      const { file } = await exportHtml(deckOf(image("i1", { crop: CROP })), { imageUrl: () => undefined, readImage: read }, options);
      const data = [...new TextDecoder().decode(file.bytes).matchAll(/data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/g)].map((m) => Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0)));
      expect(data).toHaveLength(1);
      expect(latin(data[0]!)).not.toContain("Phone 12");
      return widthOf(data[0]!);
    };
    expect(await page()).toBe(16);
    expect(await page({ cutCropped: false })).toBe(32);
  });
});
