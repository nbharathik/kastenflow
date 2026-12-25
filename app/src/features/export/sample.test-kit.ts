// A page with one of every block and every kind of text, for the tests of the writers.

import { readPage, type Resolver } from "@kastenflow/web-viewer/render";

import type { Asset, ExportChoices, ExportDoc, ExportSet } from "./types";

const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

export const picture = (name: string, width = 900, height = 300): Asset => ({ bytes: PNG, type: "image/png", name, width, height });

const ask: Resolver = {
  wiki: (title, heading) => (/^(Trip plan|Packing)$/.test(title) ? { to: "note", path: `pages/${title}.md`, title, ...(heading ? { heading } : {}) } : { to: "nowhere", title }),
  link: (href) => ({ to: "nowhere", title: href }),
  picture: (src) => ({ from: "vault", path: src }),
  cite: () => ({ who: "Vaswani et al.", year: "2017", title: "Attention is all you need" }),
};

export const EVERYTHING = `Plain text with **bold**, *slanted*, ***both***, ~~struck~~, <u>under</u>, \`code\`, <span style="color: red">red</span>, <span style="background-color: yellow">marked</span>, $e^{i\\pi}+1=0$, [a link](https://example.com/a_b "Title"), [[Trip plan#Day 2|the day]], [[Somewhere else]], a note[^why] and [@vaswani].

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

> [!note] A titled note
> With text

> [!warning]
> Mind the gap

> [!success]- Folded
> Words inside

<details><summary>A toggle with **bold**</summary>

Hidden words

</details>

<!-- columns 60/40 -->

Left

<!-- column -->

Right

<!-- /columns -->

\`\`\`ts
const answer = "<42>"; // why
\`\`\`

$$
\\int_0^1 x^2\\,dx = \\tfrac13
$$

---

| Name | Size | Note |
|:---|---:|:---:|
| Oak | 12 | a \\| b |
| Ash | 7 | \`x\` |

[[Packing]]

[A site](https://example.com/)

![A map of the town](map.png "The old town")

![Gone](https://example.com/far.png)

[^why]: Because of *this*.
`;

export const doc = (over: Partial<ExportDoc> = {}, text = EVERYTHING): ExportDoc => ({
  path: "pages/Trip plan.md",
  title: "Trip plan",
  icon: "🧭",
  lang: "en",
  depth: 0,
  facts: [
    { name: "Tags", text: "#travel, #plan/spring" },
    { name: "Due date", text: "3 May 2026" },
  ],
  page: readPage(text, ask),
  comments: [
    { author: "", created: "2026-10-01T10:00:00+02:00", text: "Which bus?", section: "First", quote: "the next" },
    { author: "Ada", created: null, text: "Add a map", section: "Second", quote: "" },
  ],
  ...over,
});

export const setOf = (docs: ExportDoc[] = [doc()]): ExportSet => ({ title: docs[0]!.title, lang: docs[0]!.lang, docs, assets: new Map([["map.png", picture("map.png")]]), missed: [] });

/** A project of a home, two pages and one below the first of them. */
export const project = (): ExportSet => ({
  ...setOf([
    doc({ path: "pages/Home.md", title: "Spring", comments: [] }),
    doc({ depth: 1 }, "See [[Packing#What to take]].\n\n## Day 2\n\nWalk."),
    doc({ path: "pages/Packing.md", title: "Packing", depth: 2, comments: [] }, "## What to take\n\n![](map.png)\n\nBack to [[Trip plan]]."),
    doc({ path: "pages/Other.md", title: "Trip: plan?", depth: 1, comments: [] }, "Nothing yet."),
  ]),
  title: "Spring",
});

export const choices = (over: Partial<ExportChoices> = {}): ExportChoices => ({ format: "html", theme: "light", paper: "a4", comments: true, facts: true, ...over });
