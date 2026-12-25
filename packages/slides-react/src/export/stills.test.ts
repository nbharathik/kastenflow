// @vitest-environment node
import { writeAnimation } from "@kasten-slides/animation/file";
import { describe, expect, it } from "vitest";

import { readPictures } from "./html-assets.ts";
import { handedOn } from "./stills.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const animation = bytes(writeAnimation({ settings: { title: "Sales", inputs: [{ name: "n", kind: "number", value: "4711" }] }, code: 'text("secret plan </metadata>");' }));

describe("an animation in a file that is handed on", () => {
  it("is its picture, without the program and its numbers", () => {
    const text = new TextDecoder().decode(handedOn("assets/sales.animation.svg", animation));
    expect(text).toContain("<title>Sales</title>");
    expect(text).not.toMatch(/secret plan|4711|kasten:code/);
  });

  it("leaves every other picture as it is", () => {
    const svg = bytes("<svg><metadata>x</metadata></svg>");
    expect(handedOn("assets/a.svg", svg)).toBe(svg);
  });

  it("is left out when it cannot be read, so nothing slips through", () => {
    expect(() => handedOn("a.animation.svg", bytes("<svg><metadata>half a program"))).toThrow();
  });

  it("is never read into the pictures of an exported web page, which draws its still itself", async () => {
    const deck = { slides: [{ elements: [{ type: "image", src: "a.animation.svg" }, { type: "image", src: "b.svg" }] }], theme: {} };
    const asked: string[] = [];
    const readImage = async (path: string) => {
      asked.push(path);
      return bytes("<svg xmlns='http://www.w3.org/2000/svg'/>");
    };
    const { found } = await readPictures({ imageUrl: () => null, readImage } as never, deck as never);
    expect(asked).toEqual(["b.svg"]);
    expect([...found.keys()]).toEqual(["b.svg"]);
  });
});
