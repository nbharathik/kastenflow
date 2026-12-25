// What leaves the vault with an animation: the picture and never the program, unless a living web page was asked for.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";

const runs = vi.hoisted(() => ({
  stillOf: vi.fn(),
  standalonePage: vi.fn(),
  stepsOf: vi.fn(),
  filmOf: vi.fn(),
  pngOf: vi.fn(),
}));
// No program runs in this test's window; what is asked of one is looked at instead.
vi.mock("@kasten-slides/animation", async (real) => ({ ...(await real<object>()), ...runs }));

const { animationHtml, hasAnimation, stillFile, stillPng, webPage } = await import("./export");
const { saveFilm, saveSteps, saveStill, saveWebPage } = await import("./save-as");

const CODE = 'const secretWord = 41; text("<\\"&");';
const TABLE = "month,secretNumber\nMay,7";
const settings = { title: 'Sales & "more"', description: "A bar for each month.", inputs: [{ name: "sales", kind: "table" as const, asset: "assets/sales.csv" }, { name: "goal", kind: "number" as const, value: "98765" }] };
const OLD = '<circle id="old" r="3"/>';
const NEW = '<circle id="new" r="4"/>';

let vault: VaultClient;
let path: string;
let saved: { name: string; bytes: Uint8Array; type: string }[];
const textOf = (at = 0) => new TextDecoder().decode(saved[at]!.bytes);
const programless = (text: string) => {
  const plain = text.replace(/(?:%[0-9A-F]{2})+/g, decodeURIComponent);
  for (const word of ["secretWord", "secretNumber", "98765", "<metadata", "<kasten:", "<script"]) expect(plain).not.toContain(word);
};

beforeEach(async () => {
  vault = new MemoryVault({}) as unknown as VaultClient;
  path = (await vault.createAnimation({ settings, code: CODE, still: OLD })).path;
  vault.assetTable = async () => TABLE;
  saved = [];
  vault.saveDownload = async (name, bytes, type) => {
    saved.push({ name, bytes, type });
    return `Downloads/${name}`;
  };
  runs.stillOf.mockResolvedValue({ still: NEW, settings: {} });
  runs.standalonePage.mockResolvedValue(`<!doctype html><p title="x">${CODE}</p>`);
  runs.pngOf.mockResolvedValue({ arrayBuffer: async () => new Uint8Array([1, 2]).buffer });
});
afterEach(() => vi.clearAllMocks());

describe("one without a picture", () => {
  it("is its title in a plain frame, never words for the person at home, and never an error", async () => {
    const undrawn = (await vault.createAnimation({ settings, code: CODE, still: '<text x="9">Not drawn yet</text>' })).path;
    vault.animationKnown = async () => false;
    for (const [at, title] of [[undrawn, "Sales &amp; "], ["assets/long-gone.animation.svg", "Long gone"]] as const) {
      const svg = await stillFile(vault, at);
      expect(svg).toContain(title);
      expect(svg).not.toContain("Not drawn yet");
      const html = (await animationHtml(vault, at, { alive: true })).replace(/(?:%[0-9A-F]{2})+/g, decodeURIComponent);
      expect(html).toContain(title);
      expect(html).not.toContain("Not drawn yet");
      await stillPng(vault, at);
      expect(runs.pngOf.mock.lastCall![0]).toContain(title);
    }
    expect(runs.stillOf).not.toHaveBeenCalled();
  });
});

describe("the still that goes out", () => {
  it("has the picture and its words, drawn as the program is now, and nothing of the program", async () => {
    const svg = await stillFile(vault, path);
    expect(svg).toContain(NEW);
    expect(svg).toContain("A bar for each month.");
    programless(svg);
    expect(runs.stillOf.mock.calls[0]![1]).toMatchObject({ inputs: { sales: TABLE }, theme: { dark: false } });
    // The vault keeps what it had.
    expect((await vault.animation(path)).text).toContain(OLD);
  });

  it("is the one in the file when nobody here has allowed the program, or when it does not run", async () => {
    vault.animationKnown = async () => false;
    expect(await stillFile(vault, path)).toContain(OLD);
    expect(runs.stillOf).not.toHaveBeenCalled();
    vault.animationKnown = async () => true;
    runs.stillOf.mockRejectedValue(new Error("no"));
    expect(await stillFile(vault, path)).toContain(OLD);
  });

  it("is a PNG twice its size for a document", async () => {
    expect([...(await stillPng(vault, path))]).toEqual([1, 2]);
    expect(runs.pngOf).toHaveBeenCalledWith(NEW, expect.objectContaining({ width: 960 }), 1920);
    await stillPng(vault, path, { width: 700 });
    expect(runs.pngOf.mock.lastCall![2]).toBe(700);
  });
});

describe("an animation in an exported web page", () => {
  it("is a picture unless it was asked to stay alive", async () => {
    const html = await animationHtml(vault, path);
    expect(html).toMatch(/^<img src="data:image\/svg\+xml[^"]*" alt="A bar for each month\."[^>]*>$/);
    programless(html);
    expect(runs.standalonePage).not.toHaveBeenCalled();
  });

  it("stays alive in a frame that may run scripts and nothing else, with the still behind it", async () => {
    const box = document.createElement("div");
    box.innerHTML = await animationHtml(vault, path, { alive: true });
    const frame = box.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("srcdoc")).toBe(`<!doctype html><p title="x">${CODE}</p>`);
    expect(frame.title).toBe(settings.title);
    expect(frame.hasAttribute("allow")).toBe(false);
    programless(box.querySelector("img")!.src);
    // The files of the vault it reads are written in.
    expect(runs.standalonePage.mock.calls[0]![1]).toMatchObject({ inputs: { sales: TABLE } });
  });

  it("is a picture when its program is not known here, or does not run", async () => {
    runs.standalonePage.mockRejectedValueOnce(new Error("no"));
    programless(await animationHtml(vault, path, { alive: true }));
    vault.animationKnown = async () => false;
    programless(await animationHtml(vault, path, { alive: true }));
    expect(runs.standalonePage).toHaveBeenCalledTimes(1);
  });

  it("is seen in a page's Markdown", () => {
    expect(hasAnimation("a\n\n![b](../assets/ball.animation.svg)")).toBe(true);
    expect(hasAnimation("![[ball.animation.svg|300]]")).toBe(true);
    expect(hasAnimation("![b](../assets/ball.svg) ball.animation.svg.bak")).toBe(false);
  });
});

describe("saving one", () => {
  it("saves the still under the animation's name", async () => {
    expect(await saveStill(vault, path, "svg")).toMatch(/^Downloads\/.*\.svg$/);
    expect(saved[0]!.name).not.toContain(".animation");
    programless(textOf());
    await saveStill(vault, path, "png");
    expect(saved[1]).toMatchObject({ type: "image/png" });
  });

  it("numbers the steps, and a slash in a name makes no folder", async () => {
    runs.stepsOf.mockResolvedValue(Array.from({ length: 10 }, (_, i) => ({ svg: `${i}`, name: i ? "" : "A/B", notes: "", step: i, time: 0 })));
    const places = await saveSteps(vault, path);
    expect(places).toHaveLength(10);
    expect(saved[0]!.name).toMatch(/ 01 A-B\.png$/);
    expect(saved[9]!.name).toMatch(/ 10\.png$/);
  });

  it("saves a film, and nothing once it was stopped", async () => {
    const onProgress = vi.fn();
    runs.filmOf.mockImplementation(async (_: unknown, o: { onProgress: (n: number) => void }) => {
      o.onProgress(0.5);
      return { blob: { arrayBuffer: async () => new ArrayBuffer(3) } };
    });
    await saveFilm(vault, path, "webm", { onProgress });
    expect(onProgress).toHaveBeenCalledWith(0.5);
    expect(saved[0]).toMatchObject({ type: "video/webm" });
    const stop = new AbortController();
    runs.filmOf.mockImplementation(async () => {
      stop.abort();
      return { blob: { arrayBuffer: async () => new ArrayBuffer(3) } };
    });
    await expect(saveFilm(vault, path, "gif", { signal: stop.signal })).rejects.toThrow();
    expect(saved).toHaveLength(1);
  });

  it("saves a web page that lives, and says why when the program does not run", async () => {
    await saveWebPage(vault, path);
    const page = new DOMParser().parseFromString(textOf(), "text/html");
    expect(page.title).toBe(settings.title);
    expect([...page.querySelectorAll("iframe")].map((f) => f.getAttribute("sandbox"))).toEqual(["allow-scripts"]);
    expect(page.querySelectorAll("script")).toHaveLength(0);
    runs.standalonePage.mockRejectedValueOnce(new Error("It has no end."));
    await expect(webPage(vault, path)).rejects.toThrow("It has no end.");
  });
});
