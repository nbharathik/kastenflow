import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Notes } from "../../present/notes.tsx";
import { toMarkdown } from "./to-markdown.ts";

/** A box holding `html`, as the notes editor's box would. */
function box(html: string): HTMLElement {
  const root = document.createElement("div");
  // Test markup only, written here.
  root.innerHTML = html;
  return root;
}

/** The notes drawn the way the editor fills its box, then read back. */
const roundTrip = (markdown: string): string => toMarkdown(box(renderToStaticMarkup(<Notes markdown={markdown} />)).firstElementChild!);

describe("reading the notes box back into Markdown", () => {
  it("gives back the Markdown the notes were drawn from", () => {
    for (const markdown of [
      "Plain words",
      "Two lines\nof one paragraph",
      "Say **hello**, *softly* and ~~never~~ ==this==.\n\nThen `code` and [a link](https://example.com).",
      "# A heading\n\n## A smaller one\n\nWords under it.",
      "- one\n- two\n\n1. first\n2. second",
      "> Quoted\n> twice",
      "```\nlet a = 1;\n```",
      "---",
      "Both: ***strong and soft*** here.",
    ]) {
      expect(roundTrip(markdown), markdown).toBe(markdown);
    }
  });

  it("draws bold and italic together without a stray asterisk", () => {
    const html = renderToStaticMarkup(<Notes markdown="***both***" />);
    expect(html).toContain("<strong><em>both</em></strong>");
    expect(html).not.toContain("*");
    expect(toMarkdown(box("<p><b><i>both</i></b></p>"))).toBe("***both***");
  });

  it("reads what the browser makes of typing and its style commands", () => {
    expect(toMarkdown(box("Hello <b>big</b> <i>world</i><div>next line</div><div><br></div>"))).toBe("Hello **big** *world*\n\nnext line");
    expect(toMarkdown(box('<p><span style="font-weight: bold">Bold</span> and <strike>gone</strike></p>'))).toBe("**Bold** and ~~gone~~");
    expect(toMarkdown(box("<p>a<br>b</p><p><br></p><p>c</p>"))).toBe("a\nb\n\nc");
  });

  it("keeps the marks outside the spaces at the ends of styled words", () => {
    expect(toMarkdown(box("<p>say<b> this </b>now</p>"))).toBe("say **this** now");
  });

  it("keeps the lines of a code block, which the browser breaks with a line break", () => {
    expect(toMarkdown(box("<pre><code>let a = 1;<br>let b = 2;<br><br></code></pre><p>After</p>"))).toBe("```\nlet a = 1;\nlet b = 2;\n\n```\n\nAfter");
  });

  it("gives nothing for an empty box, or one the browser left a break in", () => {
    expect(toMarkdown(box(""))).toBe("");
    expect(toMarkdown(box("<br>"))).toBe("");
    expect(toMarkdown(box("<p><br></p>"))).toBe("");
  });

  it("puts the items of a list inside an item after it", () => {
    expect(toMarkdown(box("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>"))).toBe("- a\n- b\n- c");
  });
});
