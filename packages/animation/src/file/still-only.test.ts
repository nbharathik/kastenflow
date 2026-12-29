import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { AnimationFault, readAnimation, stillOnly } from "./index";

const FOLDERS = ["../../../../fixtures/animations", "../../gallery"].map((at) => join(import.meta.dirname, at));
const files = FOLDERS.flatMap((folder) => readdirSync(folder).filter((name) => name.endsWith(".animation.svg")).map((name) => [name, readFileSync(join(folder, name), "utf8")] as const));

describe("a still without its program", () => {
  it.each(files)("%s keeps the picture and nothing of the program", (_, text) => {
    const { still, code } = readAnimation(text);
    const out = stillOnly(text);
    expect(out).toContain(still.replace(/<!--[\s\S]*?-->\n?/g, "").trim());
    expect(out).not.toMatch(/<metadata|<kasten:|CDATA/);
    if (code.trim()) expect(out).not.toContain(code.trim());
    expect(() => readAnimation(out)).toThrow(AnimationFault);
    const page = new DOMParser().parseFromString(out, "image/svg+xml");
    expect(page.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(page.documentElement.getAttribute("viewBox")).toBe(new DOMParser().parseFromString(text, "image/svg+xml").documentElement.getAttribute("viewBox"));
  });

  it("finds every place a program can stand, and leaves another picture as it is", () => {
    const plain = '<svg xmlns="http://www.w3.org/2000/svg"><title>A</title><rect/></svg>';
    expect(stillOnly(plain)).toBe(plain);
    const twice = '<svg xmlns:kasten="k"><metadata>tool</metadata><g><metadata><kasten:code>one</kasten:code></metadata></g><!-- <kasten:code>three --><kasten:code>two</kasten:code><rect/></svg>';
    expect(stillOnly(twice)).toBe('<svg xmlns:kasten="k"><g></g><rect/></svg>');
  });

  it("refuses what it cannot read rather than hand it on", () => {
    expect(() => stillOnly("<svg><metadata><kasten:code>secret</svg>")).toThrow(AnimationFault);
  });
});
