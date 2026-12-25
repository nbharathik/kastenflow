// @vitest-environment jsdom
import { DeckEngine } from "@kasten-slides/wasm";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Progress } from "../../export/job.ts";
import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { installDomShims } from "../../text/test-support.ts";
import { EditorSession } from "./session.ts";

installDomShims();

// jsdom cannot draw an SVG into a canvas, so the browser's part is a stand-in that hands back three bytes.
vi.mock("../../export/raster.ts", async (original) => ({
  ...(await original<typeof import("../../export/raster.ts")>()),
  rasterize: vi.fn(async () => Uint8Array.from([137, 80, 78])),
  rasterizeJpeg: vi.fn(async () => Uint8Array.from([255, 216, 255])),
}));

afterEach(() => vi.clearAllMocks());

async function sessionOf(title: string, slides: number): Promise<EditorSession> {
  const engine = await newDeck(title);
  const session = new EditorSession(engine, new MemoryHost(), { saveDelay: 60_000, onError: () => undefined });
  for (let i = 1; i < slides; i++) session.slides.add({ layout: "blank" });
  return session;
}

const names = (zip: Uint8Array): string[] => [...new TextDecoder("latin1").decode(zip).matchAll(/slide-\d+(?:-step-\d+)?\.png/g)].map((m) => m[0]).filter((name, i, all) => all.indexOf(name) === i);

describe("exporting slides as PNG", () => {
  it("makes one picture of the slide being edited, named for the deck and the slide", async () => {
    const session = await sessionOf("Tool use", 2);
    const { file } = await session.exports.png({ scope: "current", scale: 2, steps: "final" });
    expect(file.name).toBe(`Tool use - slide ${session.deck.slides.findIndex((s) => s.id === session.slide.id) + 1}.png`);
    expect(file.type).toBe("image/png");
    expect([...file.bytes]).toEqual([137, 80, 78]);
  });

  it("makes a zip file of the pictures when there are several", async () => {
    const session = await sessionOf("Tool use", 3);
    const { file } = await session.exports.png({ scope: "all", scale: 1, steps: "final" });
    expect(file.name).toBe("Tool use.zip");
    expect(file.type).toBe("application/zip");
    expect([...file.bytes.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(names(file.bytes)).toEqual(["slide-01.png", "slide-02.png", "slide-03.png"]);
  });

  it("makes a single file, not a zip, of a deck of one slide", async () => {
    const session = await sessionOf("Just one", 1);
    const { file } = await session.exports.png({ scope: "all", scale: 1, steps: "final" });
    expect(file.name).toBe("Just one.png");
  });

  it("draws a slide at the scale asked for", async () => {
    const { rasterize } = await import("../../export/raster.ts");
    const session = await sessionOf("Scale", 1);
    await session.exports.png({ scope: "all", scale: 4, steps: "final" });
    expect(rasterize).toHaveBeenCalledWith(expect.any(String), expect.any(String), 960, 540, 4);
  });

  it("carries a warning for what could not be done exactly, as the other exports do", async () => {
    const { rasterize } = await import("../../export/raster.ts");
    vi.mocked(rasterize).mockResolvedValueOnce(null);
    const session = await sessionOf("Warned", 2);
    const { warnings, file } = await session.exports.png({ scope: "all", scale: 1, steps: "final" });
    expect(warnings.some((w) => /slide 1/.test(w.message))).toBe(true);
    expect(file.name).toBe("Warned.png");
  });
});

describe("exporting a PowerPoint file", () => {
  it("says so when the memory runs out, and leaves the deck as it can be edited", async () => {
    const session = await sessionOf("Tool use", 2);
    const raw = vi.spyOn(DeckEngine.prototype, "exportPptx").mockImplementation(() => {
      throw new WebAssembly.RuntimeError("unreachable");
    });
    // An engine that was stopped in the middle of its work cannot be let go of either.
    const free = vi.spyOn(DeckEngine.prototype, "dispose").mockImplementation(() => {
      throw new Error("attempted to take ownership of Rust value while it was borrowed");
    });
    await expect(session.exports.pptx()).rejects.toThrow("There was not enough memory to write this file.");
    raw.mockRestore();
    free.mockRestore();
    session.slides.add({ layout: "blank" });
    expect(session.deck.slides).toHaveLength(3);
    const { file } = await session.exports.pptx();
    expect(file.name).toBe("Tool use.pptx");
    expect([...file.bytes.subarray(0, 2)]).toEqual([0x50, 0x4b]);
  });
});

describe("exporting slides as a PDF", () => {
  it("has a page for each slide, and says how far it is", async () => {
    const session = await sessionOf("Tool use", 3);
    const told: Progress[] = [];
    const { file } = await session.exports.pdf({ steps: "final", notes: false }, { progress: (now) => told.push(now) });
    expect(file.name).toBe("Tool use.pdf");
    expect(new TextDecoder("latin1").decode(file.bytes).match(/\/Type \/Page /g)).toHaveLength(3);
    expect(told.filter((now) => now.total > 0)).toEqual([1, 2, 3].map((done) => ({ doing: "Drawing the slides", done, total: 3 })));
    expect(told.at(-1)?.doing).toBe("Writing the file");
  });

  it("is not made with a slide missing", async () => {
    const { rasterizeJpeg } = await import("../../export/raster.ts");
    vi.mocked(rasterizeJpeg).mockResolvedValueOnce(Uint8Array.from([255, 216, 255])).mockResolvedValueOnce(null);
    const session = await sessionOf("Tool use", 3);
    await expect(session.exports.pdf()).rejects.toThrow("Slide 2 could not be drawn. Use Print… and “Save as PDF” instead.");
  });
});
