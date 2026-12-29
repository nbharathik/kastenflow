// @vitest-environment node
import { expect, it } from "vitest";

import type { OpenedAnimation } from "../animation-host.ts";
import { withAnimationsAgain } from "./again.ts";

const picture = (id: string, file: string) => ({ type: "image", id, src: "assets/picture.png", animationFile: file, animation: { start: "click", steps: [0, 1] } });
const open = async (path: string): Promise<OpenedAnimation> => {
  if (path !== "assets/here.animation.svg") throw new Error("not found");
  return { text: "", inputs: {}, known: true, hash: "" };
};

it("puts an animation that is still here in the place of its picture, and leaves the picture of any other", async () => {
  const text = JSON.stringify({ slides: [{ id: "s-1", elements: [picture("a", "assets/here.animation.svg")] }, { id: "s-2", elements: [{ type: "group", id: "g", children: [picture("b", "assets/gone.animation.svg")] }] }] });
  const { slides } = JSON.parse(await withAnimationsAgain(text, { open })) as { slides: unknown[] };
  expect(slides).toEqual([
    { id: "s-1", steps: 2, elements: [{ type: "image", id: "a", src: "assets/here.animation.svg", animation: { start: "click", steps: [0, 1] } }] },
    { id: "s-2", elements: [{ type: "group", id: "g", children: [{ type: "image", id: "b", src: "assets/picture.png" }] }] },
  ]);
  expect(await withAnimationsAgain('{"slides":[]}', undefined)).toBe('{"slides":[]}');
});
