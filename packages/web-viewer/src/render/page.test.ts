import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseMarkdown, parseWhole, type Md } from "./markdown";
import { pageToHtml, plainText, readPage } from "./index";
import type { Block, Resolver } from "./tree";

const FIXTURES = join(import.meta.dirname, "../../../../fixtures/roundtrip");
const body = (name: string) => readFileSync(join(FIXTURES, name), "utf8").replace(/^---\n[\s\S]*?\n---\n/, "");

const ask: Resolver = {
  wiki: (title, heading) => {
    if (/\.deck$/.test(title)) return { to: "file", path: title, kind: "deck", title: title.replace(/^.*\/|\.deck$/g, "") };
    if (/\.png$/i.test(title)) return { to: "file", path: `assets/${title}`, kind: "picture", title };
    if (/\.pdf$/.test(title)) return { to: "file", path: title, kind: "pdf", title };
    return title === "Nowhere" ? { to: "nowhere", title } : { to: "note", path: `library/${title}.md`, title, ...(heading ? { heading } : {}) };
  },
  link: (href) => ({ to: "note", path: href, title: href }),
  picture: (src) => ({ from: "vault", path: src }),
  cite: (key) => (key === "vaswani2017attention" ? { who: "Vaswani et al.", year: "2017", title: "Attention is all you need" } : null),
};
const page = (md: string) => readPage(md, ask);
const first = (md: string) => page(md).blocks[0]!;
const inlines = (block: Block) => (block.type === "paragraph" || block.type === "heading" ? block.children : []);

/** Every word anywhere in the drawn page. */
const words = (html: string) =>
  new Set(
    html
      .replace(/ (?:alt|title|data-lang|href)="([^"]*)"/g, " $1 ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;|&#39;/g, " ")
      .replace(/&amp;/g, "&")
      .match(/[\p{L}\p{N}]{3,}/gu),
  );

describe("every kind of page the app keeps", () => {
  const files = readdirSync(FIXTURES, { recursive: true }).map(String).filter((f) => f.endsWith(".md"));
  it.each(files)("%s loses no word", (name) => {
    // In a widget the names of its parts and settings are markup too: only what they say is read out.
    const md = body(name).replace(/^( *)(```|~~~)widget\n[\s\S]*?(?:^\1\2|(?![\s\S]))/gm, (widget) => widget.replace(/^[ -]*[\p{L}]+:/gmu, ""));
    const shown = words(pageToHtml(page(body(name)), { href: (t) => ("href" in t ? t.href : "path" in t ? t.path : null) }));
    // The words that are markup: they are drawn, not read out.
    const markup = /<\/?(?:details|summary|u|span|br)\b[^>]*>|<!--\s*\/?column[^>]*-->|^\s*(?:```|~~~).*$|\[![\w-]+\]|^\[[^\]]+\]:.*$|\[\^[^\]]+\]|&\w+;|&#\w+;|\]\([^)]*\)|\][[][^\]]*\]|\[\[[^\]|]*\||@[\p{L}\w:.]+/gmu;
    const wanted = md.replace(/\\(?=[\p{P}])/gu, "").replace(markup, " ").match(/[\p{L}\p{N}]{3,}/gu) ?? [];
    expect(wanted.filter((word) => !shown.has(word))).toEqual([]);
  });
});

describe("links", () => {
  it("reads `[[…]]` as the app does", () => {
    expect(inlines(first("See [[Trip plan]], [[Trip plan#Day 2]] and [[Trip plan#Day 2|the day]]. \\[[not]] `[[code]]`"))).toEqual([
      { type: "text", text: "See " },
      { type: "mention", target: { to: "note", path: "library/Trip plan.md", title: "Trip plan" }, label: "Trip plan" },
      { type: "text", text: ", " },
      { type: "mention", target: { to: "note", path: "library/Trip plan.md", title: "Trip plan", heading: "Day 2" }, label: "Trip plan › Day 2" },
      { type: "text", text: " and " },
      { type: "mention", target: { to: "note", path: "library/Trip plan.md", title: "Trip plan", heading: "Day 2" }, label: "the day" },
      { type: "text", text: ". [[not]] " },
      { type: "code", text: "[[code]]" },
    ]);
  });

  it("shows a link alone on its line as a page, an embed, a bookmark or a figure", () => {
    expect(page("[[Trip plan]]\n\n![[Trip plan#Costs]]\n\n[Example site](https://www.example.com/g)\n\nhttps://example.com/bare\n\n![1.50](a.png \"Caption\")\n\n- [[Trip plan]]").blocks.map((b) => b.type)).toEqual([
      "page",
      "embed",
      "bookmark",
      "paragraph",
      "figure",
      "list",
    ]);
    expect(first('![0.50](a.png "Caption")')).toEqual({ type: "figure", picture: { from: "vault", path: "a.png" }, alt: "", caption: "Caption", scale: 0.5 });
    expect(first("![A ball|0.75](ball.animation.svg)")).toMatchObject({ type: "figure", alt: "A ball", scale: 0.75 });
    expect(first("![A ball|0.75](ball.png)")).toMatchObject({ type: "figure", alt: "A ball|0.75", scale: 1 });
    expect(first("![[photo.png]]")).toMatchObject({ type: "figure", picture: { path: "assets/photo.png" } });
    expect(first("![[photo.png|The garden]]")).toMatchObject({ type: "figure", alt: "The garden" });
    expect(first("![[photo.png|300x200]]")).toMatchObject({ type: "figure", alt: "" });
    expect(first("![[scan.pdf]]").type).toBe("paragraph");
    expect(first("![[talk.deck]]")).toMatchObject({ type: "embed", target: { kind: "deck" } });
  });

  it("reads a live view by its name, and as a link to the project it belongs to", () => {
    const trip = { path: "library/Trip plan.md", title: "Trip plan" };
    expect(first("![[Trip plan#view:Board]]")).toEqual({ type: "embed", target: { to: "view", view: "Board", page: trip }, heading: "", label: "Trip plan › Board" });
    expect(first("![[#view:Today]]")).toEqual({ type: "embed", target: { to: "view", view: "Today" }, heading: "", label: "Today" });
    expect(first("[[Trip plan#View: Board]]")).toEqual({ type: "page", target: { to: "note", ...trip }, label: "Trip plan › Board" });
    expect(first("See [[#view:Today|my day]].")).toMatchObject({ children: [{ text: "See " }, { type: "mention", target: { to: "view" }, label: "my day" }, { text: "." }] });
    // A heading that only begins like one.
    expect(first("[[Trip plan#Viewpoint]]")).toMatchObject({ label: "Trip plan › Viewpoint", target: { heading: "Viewpoint" } });
    const html = pageToHtml(page("![[Trip plan#view:Board]]\n\n![[#view:Today]]"), { href: (t) => (t.to === "note" ? "trip.html" : null) });
    expect(html).toBe('<p class="page"><a class="mention" href="trip.html">Trip plan › Board</a></p>\n<p class="page"><span class="mention">Today</span></p>');
  });

  it("reads a bar in a table's link", () => {
    expect(first("| a |\n|---|\n| [[Trip plan\\|plan]] |")).toMatchObject({ rows: [[[{ type: "mention", label: "plan" }]]] });
  });

  it("puts no link inside a link", () => {
    const html = pageToHtml(page("[a [[Trip plan]] ![x](https://a.b/c.png) <https://e.f>](https://g.h)"), { href: (t) => ("href" in t ? t.href : "x") });
    expect(html.match(/<a /g)?.length ?? 0).toBeLessThanOrEqual(1);
  });
});

describe("blocks Markdown has no words for", () => {
  it("keeps every word of a callout's long first line", () => {
    const block = first(`> [!note] ${"word ".repeat(600)}[[Plan]] **end**`);
    expect(block.type === "callout" && plainText(block.title)).toBe(`${"word ".repeat(600)}Plan end`);
  });

  it("reads callouts, with and without a title, folded or not", () => {
    const blocks = page(body("10-callouts.md")).blocks;
    expect(blocks.map((b) => (b.type === "callout" ? [b.callout.label, plainText(b.title), b.fold] : b.type))).toEqual([
      ["Note", "Title of the note", ""],
      ["Warning", "", ""],
      ["Tip", "Folded callout", "closed"],
      ["Info", "Expanded foldable", "open"],
      "quote",
      "quote",
    ]);
    expect(first("> \\[!note] x").type).toBe("quote");
    expect(first("> [!tip] 1. First\n> body")).toMatchObject({ title: [{ type: "text", text: "1. First" }] });
  });

  it("reads toggles inside toggles and lists, and leaves an unclosed one as text", () => {
    const blocks = page(body("31-notion-blocks.md")).blocks;
    const toggles = blocks.filter((b) => b.type === "toggle");
    expect(toggles.map((t) => [plainText(t.summary), t.open, t.children.map((c) => c.type)])).toEqual([
      ["Toggle list", false, ["paragraph", "list"]],
      ["Open toggle", true, ["callout", "toggle"]],
    ]);
    expect(JSON.stringify(blocks)).toContain("Toggle in a list");
    expect(page("<details>\n<summary>Open</summary>\n\nBody").blocks.map((b) => b.type)).toEqual(["raw", "paragraph"]);
  });

  it("reads columns and their widths, at the top of a page only", () => {
    const row = page("<!-- columns 40/60 -->\n\nLeft\n\n<!-- column -->\n\nRight\n\n<!-- /columns -->\n\nAfter").blocks;
    expect(row[0]).toMatchObject({ type: "columns", widths: [40, 60], columns: [[{ type: "paragraph" }], [{ type: "paragraph" }]] });
    expect(row).toHaveLength(2);
    expect(page("<!-- columns -->\n\nNever closed").blocks.map((b) => b.type)).toEqual(["raw", "paragraph"]);
  });

  it("reads a view of pages as its name and its list, wherever a page's own blocks are", () => {
    const view = '<!-- view gallery {"name":"Reading","later":1} -->\n\n- [[Page one]]\n- [[a/plan.md|Plan]] words\n\n<!-- /view -->';
    for (const text of [view, view.replace(/\n\n/g, "\n")]) {
      expect(page(text).blocks).toMatchObject([{ type: "paragraph", children: [{ type: "strong", children: [{ text: "Reading" }] }] }, { type: "list", items: [{}, {}] }]);
    }
    expect(page(`<details>\n<summary>T</summary>\n\n${view}\n\n</details>`).blocks[0]).toMatchObject({ children: [{ type: "paragraph" }, { type: "list" }] });
    expect(page("<!-- view list -->\n\n<!-- /view -->").blocks).toEqual([]);
    // Not a view: nothing written is left out.
    expect(page(view.replace("<!-- /view -->", "")).blocks.map((b) => b.type)).toEqual(["raw", "list"]);
    expect(page("<!-- view list -->\n\nWords\n\n<!-- /view -->").blocks.map((b) => b.type)).toEqual(["raw", "paragraph", "raw"]);
  });

  it("reads the app's colours and underline, and shows other HTML as it is", () => {
    expect(inlines(first('<span style="color: red">a **b**</span> <u>c</u> <span style="color: teal">d</span>'))).toEqual([
      { type: "color", on: "text", color: "red", children: [{ type: "text", text: "a " }, { type: "strong", children: [{ type: "text", text: "b" }] }] },
      { type: "text", text: " " },
      { type: "u", children: [{ type: "text", text: "c" }] },
      { type: "text", text: " " },
      { type: "raw", text: '<span style="color: teal">' },
      { type: "text", text: "d" },
      { type: "raw", text: "</span>" },
    ]);
  });
});

describe("formulas, footnotes and citations", () => {
  it("tells a formula from a price", () => {
    expect(inlines(first("$x^2$ costs $5 and $10 or $ y$"))).toEqual([{ type: "math", tex: "x^2" }, { type: "text", text: " costs $5 and $10 or $ y$" }]);
    expect(page("Prices $5 and $10.").math).toBe(false);
    expect(page("$$\nx\n$$").blocks).toEqual([{ type: "math", tex: "x" }]);
    expect(page("> [!note] $x$\n> y").math).toBe(true);
  });

  it("numbers footnotes in the order they are named, and keeps the ones nothing names", () => {
    const { footnotes } = page("b[^two] a[^one] b[^two]\n\n[^one]: One\n[^two]: Two[^three]\n[^three]: Three\n[^four]: Four");
    expect(footnotes.map((f) => [f.id, f.n, plainText(inlines(f.children[0]!))])).toEqual([
      ["two", 1, "Two"],
      ["one", 2, "One"],
      ["three", 3, "Three"],
      ["four", 4, "Four"],
    ]);
  });

  it("names the works a citation points at", () => {
    const labels = (md: string) => inlines(first(md)).flatMap((n) => (n.type === "cite" ? [n.label] : []));
    expect(labels("[see @vaswani2017attention, p. 4; @other] and [-@vaswani2017attention]")).toEqual(["(see Vaswani et al., 2017, p. 4; other)", "(2017)"]);
    expect(labels("me@example.com, [@not a cite](https://e.org), \\[@vaswani2017attention]")).toEqual([]);
  });
});

describe("a widget", () => {
  const widget = (source: string) => pageToHtml(page("```widget\n" + source + "\n```"));

  it("is the text it stands for", () => {
    expect(widget("form: New book\ntag: book\nask: author (required)\nask: rating\nhelp: One each")).toBe("<p>New book<br>One each<br>author, rating</p>");
    expect(widget("counter: Glasses of water\nvalue: 3\ngoal: 8")).toBe("<p>Glasses of water: 3 of 8</p>");
    expect(page("```widget\nbox: Trip\n- steps: Pack\n  step: Tent\n  step: Stove\n  done: 2\n- table\n  columns: What | Cost\n  row: Tent | 120\n- field: Nights\n  value: 3\n```").blocks).toMatchObject([
      { type: "paragraph", children: [{ text: "Trip" }] },
      { type: "paragraph", children: [{ text: "Pack" }] },
      { type: "list", items: [{ checked: false }, { checked: true }] },
      { type: "table", head: [[{ text: "What" }], [{ text: "Cost" }]], rows: [[[{ text: "Tent" }], [{ text: "120" }]]] },
      { type: "paragraph", children: [{ text: "Nights: 3" }] },
    ]);
  });

  it("is shown as it is written when this version cannot read it", () => {
    for (const source of ["hologram: Hall\nsize: 4", "counter: Later\nversion: 2", ""]) {
      expect(first("```widget\n" + source + "\n```")).toEqual({ type: "code", lang: "widget", text: source });
    }
    expect(first("```widgets\ncounter\n```").type).toBe("code");
  });

  it("puts nothing of its text in the page as markup", () => {
    expect(widget("text: <img src=x onerror=alert(1)>")).not.toContain("<img");
  });
});

it("keeps headings findable, and draws a page the same way each time", () => {
  const html = pageToHtml(page("# One\n\n[down](#two)\n\n## Two\n\n[[#One]]"));
  expect(html).toBe('<h1 id="h-1">One</h1>\n<p><a href="#h-2">down</a></p>\n<h2 id="h-2">Two</h2>\n<p><a class="mention" href="#h-1">One</a></p>');
});

describe("a long note, read in pieces", () => {
  /** A tree without the places' lines and columns, which only a whole read has. */
  const shape = (node: Md): unknown => ({ ...node, position: [node.position?.start.offset, node.position?.end.offset], children: node.children?.map(shape) });

  it("is the same tree as the note read whole", () => {
    const names = readdirSync(FIXTURES).filter((f) => /^\d.*\.md$/.test(f) && f !== "08-links-images.md");
    const long = names.map((f) => body(f)).join("\n\nBetween two.\n\n") + "\n\n" + body("08-links-images.md");
    const both = `${long}\n\nMiddle.\n\n${long}`;
    expect(both.length).toBeGreaterThan(20_000);
    expect(parseMarkdown(both).children!.map(shape)).toEqual(parseWhole(both).children!.map(shape));
  }, 30_000);

  it("keeps a long list one list, and long code one block", () => {
    const list = Array.from({ length: 1200 }, (_, i) => `- [ ] item ${i} with some words\n  - inner`).join("\n");
    const code = "```js\n" + "# not a heading\n\n- not a list\n\n".repeat(1000) + "```";
    const { blocks } = page(`${list}\n\nBetween\n\n${code}\n\n$$\nx\n\ny\n$$\n\n<!--\n\n${"hidden\n\n".repeat(3000)}-->\n\nAfter`);
    expect(blocks.map((b) => b.type)).toEqual(["list", "paragraph", "code", "math", "raw", "paragraph"]);
    expect(blocks[0]).toMatchObject({ items: expect.objectContaining({ length: 1200 }) });
  }, 30_000);
});
