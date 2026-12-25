// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { pageToHtml, readPage, vaultPath, webAddress } from "./index";
import { piecesOf } from "./pieces";
import type { Block, Resolver } from "./tree";

// A resolver that answers badly on purpose: whatever it hands back, no script may come out.
const HOSTILE: Resolver = {
  wiki: (title) => ({ to: "note", path: title, title: `<img src=x onerror=alert(1)>${title}` }),
  link: (href) => ({ to: "file", path: href, kind: "other", title: href }),
  picture: (src) => ({ from: "vault", path: src }),
  cite: () => ({ who: "<script>alert(1)</script>", year: '"><svg onload=alert(1)>', title: '" onmouseover="alert(1)' }),
};

const write = (md: string) =>
  pageToHtml(readPage(md, HOSTILE), {
    href: (t) => ("path" in t ? t.path : "href" in t ? t.href : null),
    src: (p) => ("path" in p ? p.path : "href" in p ? p.href : null),
  });

/** Every element the HTML makes, read by a real parser. */
const read = (html: string) => [...new DOMParser().parseFromString(html, "text/html").body.querySelectorAll("*")];

const TAGS = new Set(
  "P BR H1 H2 H3 H4 H5 H6 UL OL LI BLOCKQUOTE DIV DETAILS SUMMARY PRE CODE HR TABLE THEAD TBODY TR TH TD FIGURE FIGCAPTION IMG A SPAN STRONG EM DEL U SUP SECTION INPUT".split(" "),
);
const ATTRIBUTES = new Set(["class", "href", "rel", "title", "src", "alt", "loading", "id", "start", "value", "open", "type", "disabled", "checked", "data-lang"]);

const ATTACKS = [
  "<script>alert(1)</script>",
  "text <script>alert(1)</script> text",
  "<img src=x onerror=alert(1)>",
  "<svg onload=alert(1)><circle/></svg>",
  "<svg><script>alert(1)</script></svg>",
  '<a href="javascript:alert(1)">x</a>',
  "<iframe src=//evil.example></iframe>",
  "<style>*{display:none}</style>",
  '<span style="color: red; background: url(//evil.example)">x</span>',
  '<span style="color: red" onclick="alert(1)">x</span>',
  "<details ontoggle=alert(1) open><summary>x</summary>\n\nbody\n\n</details>",
  "<details open><summary><img src=x onerror=alert(1)></summary>\n\nbody\n\n</details>",
  "[x](javascript:alert(1))",
  "[x](JaVaScRiPt:alert(1))",
  "[x](java&#x09;script:alert(1))",
  "[x](java&#10;script:alert(1))",
  "[x](&#1;javascript:alert(1))",
  "[x](javascript&colon;alert(1))",
  "[x](vbscript:msgbox(1))",
  "[x](data:text/html;base64,PHNjcmlwdD4=)",
  "[x](file:///etc/passwd)",
  "[x](blob:https://a.b/c)",
  "[x](//evil.example/x)",
  "[x](\\\\\\\\evil.example)",
  "<javascript:alert(1)>",
  "[x][r]\n\n[r]: javascript:alert(1)",
  '[x](https://a.b "\\" onclick=\\"alert(1)")',
  "![x](javascript:alert(1))",
  "![x](data:image/svg+xml;base64,PHN2Zz4=)",
  '![\\" onerror=\\"alert(1)](a.png)',
  '![x](a.png "\\"><script>alert(1)</script>")',
  "[[<script>alert(1)</script>]]",
  "![[<img src=x onerror=alert(1)>]]",
  "[[javascript:alert(1)|x]]",
  "```\"><script>alert(1)</script>\ncode </code></pre><script>alert(1)</script>\n```",
  "`<script>alert(1)</script>`",
  "$\\href{javascript:alert(1)}{x}$",
  "$$\n\\htmlData{x=y}{<script>alert(1)</script>}\n$$",
  "> [!<script>] x",
  "> [!note] <script>alert(1)</script>\n> body",
  "> [!constructor] x\n> y",
  "> [!__proto__] x\n> y",
  "| <script>alert(1)</script> | b |\n|---|---|\n| <img src=x onerror=alert(1)> | c |",
  "x[^1]\n\n[^1]: <script>alert(1)</script>",
  "[^\"><script>]\n\n[^\"><script>]: x",
  "[@a\"><script>alert(1)</script>]",
  "[see @key, <b onclick=alert(1)>]",
  "<!-- columns 50/50 -->\n\n<script>alert(1)</script>\n\n<!-- column -->\n\nb\n\n<!-- /columns -->",
  "<!-- --><script>alert(1)</script>",
  "<![CDATA[<script>alert(1)</script>]]>",
  "**<script>** alert(1) </script>",
  "[<img src=x onerror=alert(1)>](https://a.b)",
  "[![x](javascript:alert(1))](javascript:alert(2))",
];

describe("a page that means harm", () => {
  it.each(ATTACKS)("comes out as text: %s", (attack) => {
    for (const element of read(write(attack))) {
      expect(TAGS).toContain(element.tagName);
      for (const { name, value } of element.attributes) {
        expect(ATTRIBUTES).toContain(name);
        if (name === "href" || name === "src") expect(value.trim()).not.toMatch(/^(?!https?:|mailto:|tel:)(?:\s*[a-z][a-z0-9+.-]*:|[\\/]{2})/i);
      }
      if (element.tagName === "INPUT") expect(element.getAttribute("type")).toBe("checkbox");
    }
  });

  it("keeps every word of what it does not draw", () => {
    expect(write("a <kbd>K</kbd> <blink>b</blink>\n\n<table><tr><td>cell</td></tr></table>")).toContain("&lt;table&gt;&lt;tr&gt;&lt;td&gt;cell");
  });
});

describe("addresses", () => {
  it("follows only web, mail and phone addresses", () => {
    expect(webAddress("https://example.com/a?b=c&d=e")).toBe("https://example.com/a?b=c&d=e");
    expect(webAddress("mailto:sam@example.com")).toBe("mailto:sam@example.com");
    for (const bad of ["javascript:alert(1)", " javascript:alert(1)", "java\nscript:alert(1)", "\u0001javascript:alert(1)", "data:text/html,x", "file:///x", "blob:x", "note.md", "", "https://a@b.example/", "http://"])
      expect(webAddress(bad), bad).toBeNull();
  });

  it("never lets a path leave the vault", () => {
    expect(vaultPath("projects/a/pages/x.md", "../../../assets/p%20q.png")).toBe("assets/p q.png");
    expect(vaultPath("library/x.md", "/assets/p.png")).toBe("assets/p.png");
    for (const bad of ["../../x.png", "..%2f..%2fx.png", "a\\..\\b.png", "a%00.png", "", "#x"]) expect(vaultPath("library/x.md", bad), bad).toBeNull();
  });
});

describe("a page with an animation", () => {
  const file = readFileSync(join(import.meta.dirname, "../../../../fixtures/animations/ball.animation.svg"), "utf8");
  const md = '![A ball](assets/ball.animation.svg "Caption")\n\n![[assets/ball.animation.svg]]\n\nwords ![x](assets/ball.animation.svg)';
  const ask: Resolver = { ...HOSTILE, wiki: (path) => ({ to: "file", path, kind: "picture", title: path }) };

  it("shows it as a picture: no frame, no script and nothing of its program", () => {
    expect(file).toContain("ball.to(");
    const html = pageToHtml(readPage(md, ask), { src: (picture) => (picture.from === "vault" ? `files/${picture.path}` : null) });
    const page = new DOMParser().parseFromString(html, "text/html");
    expect([...page.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual(Array(3).fill("files/assets/ball.animation.svg"));
    expect(page.querySelectorAll("iframe, script, object, embed, svg")).toHaveLength(0);
    expect(html).not.toMatch(/ball\.to|metadata|kasten:/);
  });
});

describe("a page that is too much", () => {
  const depth = (blocks: Block[]): number => (blocks.length === 0 ? 0 : 1 + Math.max(...blocks.map((b) => ("children" in b && b.type !== "paragraph" && b.type !== "heading" ? depth(b.children as Block[]) : 0))));

  it.each([
    ["quotes", ">".repeat(3000) + " deep"],
    ["lists", Array.from({ length: 150 }, (_, i) => `${"  ".repeat(i)}- item`).join("\n")],
    ["toggles", "<details><summary>s</summary>\n\n".repeat(2000) + "deep"],
    ["closed toggles", "<details><summary>s</summary>\n\n".repeat(300) + "deep\n\n" + "</details>\n\n".repeat(300)],
    ["marks", "*a **b ".repeat(5000)],
    ["underlines", "<u>".repeat(3000) + "deep" + "</u>".repeat(3000)],
    ["open links", "[a](".repeat(5000)],
    ["open wiki links", "[[a".repeat(20000)],
    ["bangs", "![".repeat(10000)],
    ["dollars", "$a ".repeat(10000)],
    ["cites", "[@a ".repeat(20000)],
    ["columns", "<!-- columns -->\n\n".repeat(2000)],
    ["a very long line", "word ".repeat(100_000)],
  ])("reads %s without falling over", (_, md) => {
    const page = readPage(md, HOSTILE);
    expect(page.blocks.length).toBeGreaterThan(0);
    expect(depth(page.blocks)).toBeLessThan(40);
    expect(pageToHtml(page)).toMatch(/\S/);
  }, 30_000);

  it("reads a note of a megabyte, in pieces", () => {
    const part = readFileSync(join(import.meta.dirname, "../../../../fixtures/perf/long-page.md"), "utf8");
    const long = part.repeat(Math.ceil(1e6 / part.length));
    const page = readPage(long, HOSTILE);
    expect(page.blocks.length).toBeGreaterThan(4 * readPage(part, HOSTILE).blocks.length);
    // The parser's work grows with the square of a piece, so no piece may be long.
    expect(Math.max(...piecesOf(long).map((p) => p.to - p.from))).toBeLessThan(20_000);
  }, 60_000);
});
