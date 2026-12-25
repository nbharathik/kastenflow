import { afterEach, describe, expect, it, vi } from "vitest";

import { MemoryStore } from "../store/store";
import { Pictures } from "./pictures";

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

afterEach(() => vi.restoreAllMocks());

describe("the address of a picture", () => {
  const made = () => vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made");

  it("holds a drawing itself, so that opened alone it is no page of the viewer's own", async () => {
    const blobs = made();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><text>Küste ${"~".repeat(200_000)}</text></svg>`;
    for (const path of ["assets/map.svg", "assets/MAP.SVG", "diagrams/flow.drawio.svg"]) {
      const address = await new Pictures(new MemoryStore(), () => Promise.resolve(bytes(svg))).address(path, path);
      expect(address).toMatch(/^data:image\/svg\+xml;base64,/);
      expect(Buffer.from(address.split(",")[1]!, "base64").toString()).toBe(svg);
    }
    expect(blobs).not.toHaveBeenCalled();
  });

  it("is a short one for a photo, and nothing but a picture or a file to keep", async () => {
    const blobs = made();
    const pictures = new Pictures(new MemoryStore(), () => Promise.resolve(bytes("x")));
    expect(await pictures.address("assets/a.png", "1")).toBe("blob:made");
    expect(await pictures.address("assets/a.html", "2")).toBe("blob:made");
    expect(blobs.mock.calls.map(([blob]) => (blob as Blob).type)).toEqual(["image/png", "application/octet-stream"]);
  });
});
