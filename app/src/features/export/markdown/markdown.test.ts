import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { readPage, type Block, type Inline, type Page, type Resolver } from "@kastenflow/web-viewer/render";

import { choices, doc, EVERYTHING, project, setOf } from "../sample.test-kit";
import { blocksText, pageText } from "./blocks";
import { yamlText } from "./head";
import { write } from "./index";
import type { Around } from "./inline";

const words = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const ask: Resolver = {
  wiki: (title) => ({ to: "nowhere", title }),
  link: (href) => ({ to: "nowhere", title: href }),
  picture: (src) => ({ from: "vault", path: src }),
};
const around: Around = {
  link: (target) => (target.to === "web" ? target.href : target.to === "heading" ? `#${target.heading.replace(/ /g, "%20")}` : null),
  picture: (picture) => (picture.from === "vault" ? picture.path.replace(/ /g, "%20") : picture.from === "web" ? picture.href : null),
};

/** A tree without what Markdown for elsewhere leaves out on purpose: colours, links into the vault, the app's own cards and callouts. */
function bare(page: Page): unknown {
  const inline = (nodes: readonly Inline[]): Inline[] => {
    const out: Inline[] = [];
    const add = (node: Inline) => {
      const last = out.at(-1);
      if (node.type === "text" && last?.type === "text") last.text += node.text;
      else out.push(node.type === "text" ? { ...node } : node);
    };
    for (const node of nodes) {
      if (node.type === "color") inline(node.children).forEach(add);
      else if (node.type === "mention" || (node.type === "picture" && node.picture.from === "nowhere")) add({ type: "text", text: node.type === "mention" ? node.label : node.alt });
      else if (node.type === "link" && node.target.to === "nowhere") inline(node.children).forEach(add);
      else if (node.type === "raw" && node.text.startsWith("<!--")) continue;
      else if (node.type === "math") add({ type: "math", tex: node.tex.replace(/\s+/g, " ").trim() });
      else if ("children" in node) add({ ...node, children: inline(node.children) });
      else add(node);
    }
    for (const node of out) if (node.type === "text") node.text = node.text.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/ +$/, " ");
    out.forEach((node, i) => {
      // A line's end and start hold no spaces.
      const before = out[i - 1];
      const after = out[i + 1];
      if (node.type === "break" && before?.type === "text") before.text = before.text.trimEnd();
      if (node.type === "break" && after?.type === "text") after.text = after.text.trimStart();
    });
    const [first, last] = [out[0], out.at(-1)];
    if (first?.type === "text") first.text = first.text.trimStart();
    if (last?.type === "text") last.text = last.text.trimEnd();
    return out.filter((n) => n.type !== "text" || n.text);
  };
  const blocks = (list: readonly Block[]): unknown[] =>
    list.flatMap((b): unknown[] => {
      if (b.type === "paragraph") return [{ type: b.type, children: inline(b.children) }];
      if (b.type === "page" || b.type === "embed") return [{ type: "paragraph", children: [{ type: "text", text: b.label }] }];
      if (b.type === "heading") return [{ type: b.type, level: b.level, children: inline(b.children) }];
      if (b.type === "list") return [{ ...b, items: b.items.map((i) => ({ ...i, children: blocks(i.children) })) }];
      if (b.type === "columns") return b.columns.flatMap(blocks);
      if (b.type === "callout") return ["callout", ...blocks(b.children)];
      if (b.type === "quote") return [{ type: "quote", children: blocks(b.children) }];
      if (b.type === "toggle") return [{ type: "toggle", open: b.open, children: blocks(b.children) }];
      if (b.type === "table") {
        const width = Math.max(b.head.length, ...b.rows.map((r) => r.length));
        const row = (r: Inline[][]) => Array.from({ length: width }, (_, i) => inline(r[i] ?? []));
        return [{ type: b.type, align: Array.from({ length: width }, (_, i) => b.align[i] ?? null), head: row(b.head), rows: b.rows.map(row) }];
      }
      if (b.type === "figure") return [{ ...b, scale: 1 }];
      if (b.type === "raw") return b.text.startsWith("<!--") ? [] : [b];
      return [b];
    });
  return { blocks: blocks(page.blocks), footnotes: page.footnotes.map((n) => blocks(n.children)) };
}

describe("Markdown read again", () => {
  const FIXTURES = "../fixtures/roundtrip";
  const names = readdirSync(FIXTURES).filter((name) => /^\d.*\.md$/.test(name) && !/callouts|notion|realistic|crlf/.test(name));

  it.each(names)("is the page it was written from: %s", (name) => {
    const body = readFileSync(`${FIXTURES}/${name}`, "utf8").replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
    const page = readPage(body, ask);
    const text = pageText(page, around);
    expect(bare(readPage(text, ask)), text).toEqual(bare(page));
    // Written again it does not change any more.
    expect(pageText(readPage(text, ask), around)).toBe(text);
  });

  const text = (value: string): Block => ({ type: "paragraph", children: [{ type: "text", text: value }] });
  it.each(["# no heading", "1. no list", "- no list", "+ x\n- y", "> no quote", "a *b* _c_ `d` ~~e~~", "[a](b) [[c]] [^d] ![e](f)", "<b>no tag</b> &amp; a < b & c", "$x$ and $$y$$", "$5 and $10", "a\\*b \\ c \\", "| a |\n|---|", "title\n---", "===", "snake_case __init__ 2*3*4", "[x]: y", "[ ] no box", "***", "~~~", "costs ~5 or ~6", "$5 *a* $6"])("keeps words that look like markup as words: %s", (value) => {
    const out = blocksText([text(value)], around);
    expect(readPage(out, ask).blocks, out).toEqual([text(value)]);
    const item: Block[] = [{ type: "list", ordered: false, start: 1, loose: false, items: [{ children: [text(value)] }] }];
    expect(readPage(blocksText(item, around), ask).blocks).toEqual(item);
  });

  it("does not put a backslash where nothing would be read wrongly", () => {
    for (const plain of ["snake_case and 5 * 3 = 15, a < b, R&D, #tag, $5 and $10, [aside] (so), 50% - 60%, C:\\new!", "1.5 metres, 2) what", "~5 minutes"]) expect(blocksText([text(plain)], around)).toBe(plain);
  });

  it("keeps marks that touch each other, words and signs", () => {
    const t = (value: string): Inline => ({ type: "text", text: value });
    const strong = (...children: Inline[]): Inline => ({ type: "strong", children });
    const em = (...children: Inline[]): Inline => ({ type: "em", children });
    for (const children of [[strong(em(t("a")))], [strong(t("a")), em(t("b"))], [em(t("a")), t(" "), strong(t("b"))], [strong(t("a"), t(" "), em(t("b"))), t(", c")], [t("x "), strong(t("(a)")), t(" y")], [em(t("a "), strong(t("b")), t(" c"))]] as Inline[][]) {
      const out = blocksText([{ type: "paragraph", children }], around);
      const again = readPage(out, ask).blocks[0]!;
      expect(blocksText([again], around), out).toBe(out);
    }
    expect(blocksText([{ type: "paragraph", children: [t("un"), strong(t("(a)")), t("b"), strong(t(" c "))] }], around)).toBe("un<strong>(a)</strong>b **c**");
  });
});

describe("Markdown files", () => {
  it("writes everything a page can hold", async () => {
    const out = await write(setOf(), choices(), {});
    expect(out.name).toBe("Trip plan");
    expect(out.files.map((f) => f.name)).toEqual(["Trip plan.md", "assets/map.png"]);
    expect(words(out.files[0]!.bytes)).toMatchInlineSnapshot(`
      "---
      title: Trip plan
      language: en
      tags: [travel, plan/spring]
      due_date: 3 May 2026
      ---

      # Trip plan

      Plain text with **bold**, *slanted*, _**both**_, ~~struck~~, <u>under</u>, \`code\`, red, marked, $e^{i\\pi}+1=0$, [a link](https://example.com/a_b "Title"), [the day](#day-2), Somewhere else, a note[^why] and (Vaswani et al., 2017).

      # First

      A line  
      and the next, 5 * 3 = 15, snake_case, $5 and $10.

      ## Second

      ### Third

      - One
      - Two
        - Inside
      - [ ] To do
      - [x] Done

      3. Three
      4. Four

      > A quote
      >
      > of two paragraphs

      > [!NOTE]
      > **A titled note**
      >
      > With text

      > [!WARNING]
      > Mind the gap

      > **✅ Folded**
      >
      > Words inside

      <details>
      <summary>A toggle with <strong>bold</strong></summary>

      Hidden words

      </details>

      Left

      Right

      \`\`\`ts
      const answer = "<42>"; // why
      \`\`\`

      $$
      \\int_0^1 x^2\\,dx = \\tfrac13
      $$

      ---

      | Name | Size | Note   |
      | :--- | ---: | :----: |
      | Oak  |   12 | a \\| b |
      | Ash  |    7 | \`x\`    |

      Packing

      [A site](https://example.com/)

      ![A map of the town](assets/map.png "The old town")

      ![Gone](https://example.com/far.png)

      [^why]: Because of *this*.

      ---

      **Comments**

      1. “the next”: Which bus? (Oct 1, 2026, 10:00 AM)
      2. Second: Add a map (Ada)
      "
    `);
  });

  it("is one file without pictures, and has no head when nothing was asked for", async () => {
    const out = await write(setOf([doc({ lang: null }, "Hello")]), choices({ facts: false, comments: false }), {});
    expect(out).toMatchObject({ name: "Trip plan.md", files: [{ name: "Trip plan.md" }] });
    expect(words(out.files[0]!.bytes)).toBe("# Trip plan\n\nHello\n");
  });

  it("writes a project as a folder like its tree, with links that lead from file to file", async () => {
    const out = await write(project(), choices({ comments: false }), {});
    expect(out.files.map((f) => f.name)).toEqual(["Spring.md", "Trip plan.md", "Trip plan/Packing.md", "Trip plan-2.md", "assets/map.png"]);
    expect(words(out.files[1]!.bytes)).toContain("[Packing › What to take](Trip%20plan/Packing.md#what-to-take)");
    expect(words(out.files[2]!.bytes)).toContain("![](../assets/map.png)");
    expect(words(out.files[2]!.bytes)).toContain("[Trip plan](<../Trip plan.md>)".replace(/<|>/g, "").replace(" plan.md", "%20plan.md"));
  });

  it("quotes only the YAML that needs it", () => {
    expect(["3 May 2026", "a: b", "yes", "12", "#x", "Ada Lovelace"].map(yamlText)).toEqual(["3 May 2026", '"a: b"', '"yes"', '"12"', '"#x"', "Ada Lovelace"]);
  });
});

it("knows its own sample", () => expect(EVERYTHING).toContain("columns"));
