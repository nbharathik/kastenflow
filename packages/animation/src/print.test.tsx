import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AnimationView } from "./AnimationView";
import { type AnimationTheme, DARK, LIGHT } from "./theme";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const text = readFileSync(join(import.meta.dirname, "../gallery/pendulum.animation.svg"), "utf8");

let box: HTMLElement;
let root: Root;
beforeEach(() => {
  box = document.createElement("div");
  root = createRoot(box);
});
afterEach(() => act(() => root.unmount()));

const pictures = async (theme: AnimationTheme) => {
  await act(async () => root.render(<AnimationView file={text} theme={theme} still />));
  return [".ka-still", ".ka-paper"].map((at) => decodeURIComponent(box.querySelector<HTMLImageElement>(at)?.src ?? ""));
};

describe("a print", () => {
  it("has the still in light colours when the page is dark", async () => {
    const [shown, paper] = await pictures(DARK);
    expect(shown).toContain(DARK.accent);
    expect(paper).toContain(LIGHT.accent);
    expect(paper).not.toContain(DARK.accent);
  });
  it("uses the still that is shown when the page is light", async () => {
    const [shown, paper] = await pictures(LIGHT);
    expect(shown).toContain(LIGHT.accent);
    expect(paper).toBe("");
  });
});
