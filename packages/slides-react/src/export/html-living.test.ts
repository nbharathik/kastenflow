import { GALLERY } from "@kasten-slides/animation/gallery";
import type { Deck, Element, Slide } from "@kasten-slides/wasm";
import { beforeAll, describe, expect, it } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { loadEngine } from "../test/engine.ts";
import { exportHtml } from "./html.ts";
import { moveOf } from "./html-living-boot.js";
import { livingOn } from "./html-living.tsx";

beforeAll(loadEngine);

const pendulum = GALLERY.find((item) => item.id === "pendulum")!.text;
const picture = (id: string, animation?: object, extra: object = {}): Element => ({ type: "image", id, x: 0, y: 0, w: 480, h: 270, src: `assets/${id}.animation.svg`, ...(animation ? { animation } : {}), ...extra }) as unknown as Element;
const slide = (elements: Element[], steps = 0): Slide => ({ id: "s", layout: "blank", elements, ...(steps ? { steps } : {}) });
const { theme } = plainDeck([]).deck;
const shows = (elements: Element[], steps = 0) => livingOn(theme, slide(elements, steps)).map(({ element, steps: at }) => [element.id, at.map((s) => s.show)]);

describe("what an animation of the page shows at each step of its slide", () => {
  it("goes through its own steps with the slide's, and says which is its last", () => {
    const [one] = livingOn(theme, slide([picture("a", { steps: [0, 2, 3] })], 3));
    expect(one?.steps).toEqual([{ opacity: 1, show: 0 }, { opacity: 1, show: 2 }, { opacity: 1, show: 3, last: true }, { opacity: 1, show: 3, last: true }]);
  });

  it("plays through without steps, waits for its click, and is left a picture when it never starts", () => {
    expect(shows([picture("a"), picture("b", { start: "click", at: 2 }), picture("c", { start: "never" })], 2)).toEqual([["a", ["through", "through", "through"]], ["b", ["waits", "waits", "through"]]]);
  });

  it("is out of sight and dimmed as its own states and its group's say", () => {
    const inside = picture("a", undefined, { stepStates: { 2: "dimmed" }, style: { opacity: 0.5 } });
    const group = { type: "group", id: "g", children: [inside], stepStates: { 0: "hidden", 1: "normal" } } as unknown as Element;
    const [one] = livingOn(theme, slide([group], 2));
    expect(one?.steps.map((s) => s.opacity)).toEqual([0, 0.5, 0.5 * theme.dimmedOpacity]);
  });
});

describe("how the page follows the steps", () => {
  const at = (show: "through" | number) => ({ show });
  it("plays forward, stands at the end going back, and goes on as it is when nothing changed", () => {
    expect(moveOf(at(0), at(1), { arrived: false, step: 1, from: 0 })).toBe("play");
    expect(moveOf(at(1), at(0), { arrived: false, step: 0, from: 1 })).toBe("end");
    expect(moveOf(at("through"), at("through"), { arrived: false, step: 1, from: 0 })).toBeNull();
  });
  it("starts with its slide, stands where it was when the slide comes back, and at its end when it was not here before", () => {
    expect(moveOf(null, at(0), { arrived: true, step: 0, from: 4 })).toBe("play");
    expect(moveOf(at(2), at(2), { arrived: true, step: 2, from: 0 })).toBe("resume");
    expect(moveOf(null, at(2), { arrived: true, step: 2, from: 0 })).toBe("end");
  });
});

describe("a deck with animations that may not run here", () => {
  const deck: Deck = { ...plainDeck([]).deck, slides: [slide([picture("a")])] };
  const made = async (known: boolean | null) => {
    const host = { imageUrl: () => undefined, readImage: async () => new TextEncoder().encode(pendulum) };
    const animations = known === null ? undefined : { open: async () => ({ text: pendulum, inputs: {}, known, hash: "" }), allow: async () => {} };
    const { file, warnings } = await exportHtml(deck, { ...host, ...(animations ? { animations } : {}) });
    return { html: new TextDecoder().decode(file.bytes), warnings: warnings.map((w) => w.message) };
  };

  it("shows the still, without the program and without what plays one, and says why", async () => {
    for (const [known, words] of [[false, /has not been played on this computer/], [null, /cannot be played here/]] as const) {
      const { html, warnings } = await made(known);
      expect(warnings.some((w) => words.test(w))).toBe(true);
      const { images, animations, slides } = JSON.parse(new DOMParser().parseFromString(html, "text/html").getElementById("ks-data")?.textContent ?? "{}");
      expect(images).toHaveLength(1);
      expect(decodeURIComponent(images[0])).toMatch(/^data:image\/svg\+xml.*<svg/s);
      expect(decodeURIComponent(images[0])).not.toMatch(/kasten:code|<metadata/);
      expect(animations).toBeUndefined();
      expect(slides[0].animations).toBeUndefined();
      expect(html).not.toContain("followAnimations(reveal, data, isAgain)");
      expect(html).not.toContain("ks-show-animation");
    }
  });
});
