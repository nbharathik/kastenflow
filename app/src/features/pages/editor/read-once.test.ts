// A page is taken apart once when it opens. What each block shows must be what
// that block gives read on its own, as saving reads it.

import type { Node } from "@milkdown/kit/prose/model";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { markdownFixtures } from "../../../test/fixtures";
import { splitFrontmatter } from "../markdown/frontmatter";
import { loadMarkdown, type MarkdownCodec } from "../markdown/lossless";
import { SAMPLE_PAGE } from "../sample-page";
import { milkdownCodec } from "./milkdown-codec";

const editor = useTestEditor();

const PAGES: [string, string][] = [
  ...markdownFixtures().map((f): [string, string] => [f.name, splitFrontmatter(f.text).body]),
  ["the sample page", SAMPLE_PAGE],
  ["references", "See [a][ref], [ref] and a note[^1].\n\n- [ ] [b][ref]\n\n[ref]: https://a.org 'T'\n\n[^1]: Said *so*.\n\nlast [x] y\n"],
  ["mixed marks", "* one *two* __three__\n+ four\n\n1) a\n2) b\n\n> [!tip]- T\n> x == y\n\n|a|b|\n|-|-|\n|x<br>y|*z*|\n\n<details>\n<summary>S</summary>\n\nin $x$\n\n</details>\n"],
  ["columns", "<!-- columns 40/60 -->\n\nleft\n\n<!-- column -->\n\n- r\n\n<!-- /columns -->\n\nafter\n"],
];

describe("a page read in one go", () => {
  it.each(PAGES)("shows the same as block by block: %s", (_name, body) => {
    const codec = milkdownCodec(editor.ctx);
    const inTwo: MarkdownCodec<Node> = { ...codec, read: undefined };
    const said = (c: MarkdownCodec<Node>) => loadMarkdown(c, body).snapshot.units.map((u) => ({ ...u, nodes: u.nodes.map((n) => n.toJSON() as unknown) }));
    expect(said(codec)).toEqual(said(inTwo));
  });
});
