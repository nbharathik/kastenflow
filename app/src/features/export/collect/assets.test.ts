import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { loadSlides } from "@kasten-slides/wasm";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { Assets } from "./assets";

// This window draws no pictures.
beforeAll(() => void vi.stubGlobal("Image", undefined));
beforeAll(async () => loadSlides(await readFile(join(import.meta.dirname, "../../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm"))));

const part = (mark: number, data: string | number[]) => {
  const bytes = typeof data === "string" ? [...new TextEncoder().encode(data)] : data;
  return [0xff, mark, 0, bytes.length + 2, ...bytes];
};
/** A photograph as a phone writes it, with the place in its EXIF block. */
const PHOTO = Uint8Array.from([0xff, 0xd8, ...part(0xe1, "Exif\0\0MM\0*GPS 48.8584 N"), ...part(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]), ...part(0xda, [1, 1, 0, 0, 63, 0]), 1, 2, 3, 0xff, 0xd9]);
const text = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

describe("the pictures an export takes along", () => {
  it("go without the place and the camera", async () => {
    const assets = new Assets(async () => PHOTO);
    expect(text(PHOTO)).toContain("GPS");
    expect(await assets.picture("assets/holiday.jpg")).toBe(true);
    const made = assets.found.get("assets/holiday.jpg")!;
    expect([made.name, made.type]).toEqual(["holiday.jpg", "image/jpeg"]);
    expect(text(made.bytes)).not.toContain("GPS");
    expect([...assets.untold]).toEqual([]);
  });

  it("say which one could not be cleaned", async () => {
    const assets = new Assets(async () => Uint8Array.from([1, 2, 3]));
    await assets.picture("assets/odd.jpg");
    expect(assets.found.get("assets/odd.jpg")?.bytes).toEqual(Uint8Array.from([1, 2, 3]));
    expect([...assets.untold]).toEqual(["odd.jpg"]);
  });
});
