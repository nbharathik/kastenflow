// What goes out is exactly what the preview lists, and nothing private is ever in it.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublishedNow, PublishSource, SourcePage } from "../types";
import { buildSite, type Around, type Draw, type SiteBuild } from "./build";
import { POLICY } from "./page";

// The test runner empties style sheets, so they are read from the disk.
vi.mock("./style.css?raw", () => ({ default: readFileSync(join(import.meta.dirname, "style.css"), "utf8") }));
vi.mock("../../../fonts.css?raw", () => ({ default: readFileSync(join(import.meta.dirname, "../../../fonts.css"), "utf8") }));

const FIXTURES = join(import.meta.dirname, "../../../../../fixtures");
const file = (path: string) => new Uint8Array(readFileSync(join(FIXTURES, path)));
const PNG = file("assets/wide.png");
const JPEG = file("assets/photo.jpg");
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><!-- where it was drawn --><rect width="20" height="10"/></svg>');

const VAULT: Record<string, Uint8Array> = {
  "assets/IMG_2034 harbour.jpg": JPEG,
  "assets/wide.png": PNG,
  "assets/logo.svg": SVG,
  "library/Login-flow.drawio.svg": SVG,
};

const draw: Draw = {
  svg: () => Promise.resolve(PNG),
  card: (title) => Promise.resolve(new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new TextEncoder().encode(title)])),
  slides: () =>
    Promise.resolve([
      { number: 1, png: PNG, title: "Hello", text: ["Hello", "A talk"] },
      { number: 2, png: JPEG, title: "The end", text: ["The end"] },
    ]),
};

const around = (over: Partial<Around> = {}): Around => ({
  siteUrl: "https://sam.github.io/pages/",
  listed: false,
  published: [],
  readAsset: (path) => (VAULT[path] ? Promise.resolve(VAULT[path]) : Promise.reject(new Error("There is no such file"))),
  files: ["assets/IMG_2034 harbour.jpg", "assets/wide.png", "assets/logo.svg", "library/Login-flow.drawio", "assets/gone.png"],
  draw,
  ...over,
});

const page = (title: string, body: string, over: Partial<SourcePage> = {}): SourcePage => {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return { path: `projects/trip/pages/${slug}.md`, id: `01ID${slug}`, title, icon: null, cover: null, parent: null, slug, body, mark: `m-${slug}`, ...over };
};
const one = (body: string, over: Partial<SourcePage> = {}): PublishSource => {
  const first = page("Trip plan", body, { slug: "", ...over });
  return { kind: "page", path: first.path, title: first.title, slug: "trip-plan", pages: [first], leftOut: [] };
};
const project = (...pages: SourcePage[]): PublishSource => ({ kind: "project", path: "projects/trip/_project.md", title: "Trip", slug: "trip", pages, leftOut: [] });
const home = (body: string) => page("Trip", body, { path: "projects/trip/_project.md", slug: "" });

const textOf = (site: SiteBuild, path: string) => site.files.find((f) => f.path === path)?.text ?? "";
const all = (site: SiteBuild) => site.files.map((f) => `${f.path}\n${f.text ?? ""}`).join("\n");
const read = (html: string) => new DOMParser().parseFromString(html, "text/html");

beforeEach(() => {
  // The fonts are files of the app, which only its window can fetch.
  vi.stubGlobal("fetch", (url: string) => Promise.resolve(new Response(readFileSync(join(import.meta.dirname, "../../../assets/fonts/inter", url.split("/").pop()!)))));
});

describe("what goes out", () => {
  it("is what the preview lists, and nothing else", async () => {
    const site = await buildSite(
      project(home("Hello ![](../../assets/wide.png)"), page("Day one", "![A boat](<../../../assets/IMG_2034 harbour.jpg>) ![[Login-flow.drawio]]\n\n![[logo.svg]]")),
      around(),
    );
    const own = site.files.map((f) => f.path).filter((path) => path.startsWith("trip/"));
    const listed = [...site.pages.map((p) => `${p.address}index.html`), ...site.pictures.map((p) => p.file)];
    expect([...own].sort()).toEqual([...new Set(listed)].sort());
    expect(new Set(site.files.map((f) => f.path)).size).toBe(site.files.length);
    expect(site.pages.map((p) => p.address)).toEqual(["trip/", "trip/day-one/"]);
    expect(site.pages[1]!.page).toEqual({ path: "projects/trip/pages/day-one.md", id: "01IDday-one", title: "Day one", slug: "day-one", mark: "m-day-one" });
    for (const path of site.files.map((f) => f.path).filter((path) => !path.startsWith("trip/"))) expect(path).toMatch(/^(?:index\.html|404\.html|look\/[a-z0-9.-]+)$/);
    // Every address in a page is a file that goes out too.
    for (const { address } of site.pages) {
      const doc = read(textOf(site, `${address}index.html`));
      for (const element of doc.querySelectorAll("img[src], link[href], a[href]")) {
        const to = new URL(element.getAttribute("src") ?? element.getAttribute("href")!, `https://x.invalid/${address}`);
        expect(to.host).toBe("x.invalid");
        const path = to.pathname.slice(1);
        expect(site.files.map((f) => f.path)).toContain(path.endsWith("/") ? `${path}index.html` : path);
      }
    }
  });

  it("names a picture by what is in it, sends a photo from the vault and a drawing only as pixels", async () => {
    const site = await buildSite(one("![](<../../../assets/IMG_2034 harbour.jpg>)\n\n![[logo.svg]]\n\n![](../../../assets/logo.svg)"), around());
    const pictures = site.files.filter((f) => f.path.includes("/files/"));
    expect(pictures.every((f) => /^trip-plan\/files\/[0-9a-f]{16}\.(?:jpg|png)$/.test(f.path))).toBe(true);
    expect(pictures.find((f) => f.path.endsWith(".jpg"))).toEqual({ path: expect.any(String), asset: "assets/IMG_2034 harbour.jpg" });
    expect(all(site)).not.toMatch(/svg|IMG_2034|harbour|logo/i);
    expect(site.files.some((f) => f.asset?.endsWith(".svg"))).toBe(false);
    expect(site.pictures.find((p) => p.from === "assets/logo.svg")?.on).toEqual(["Trip plan"]);
  });

  it("is the same whether or not there is a site yet", async () => {
    const paths = async (siteUrl: string | null) => (await buildSite(one("Hello"), around({ siteUrl }))).files.map((f) => f.path);
    expect(await paths(null)).toEqual(await paths("https://sam.github.io/pages/"));
  });

  it("leaves the first page of the site silent about what is on it", async () => {
    const site = await buildSite(one("Hello"), around());
    for (const path of ["index.html", "404.html"]) expect(textOf(site, path)).not.toMatch(/trip/i);
    expect(textOf(site, "404.html")).toContain('href="/pages/look/site.css"');
  });
});

describe("what is private", () => {
  const SECRETS = `---
status: Salary
---
<!-- the lawyer said no -->
Before <!-- quietly --> after [[projects/hidden/pages/merger-plan]] and [the plan](../../hidden/pages/merger-two.md).

See [](../../hidden/pages/merger-three.md), [note](kasten:note/01SECRETID), [paper](kasten:pdf/sources/secret-paper.pdf?page=2) and [x](file:///home/sam/secret-file.txt "secret-title").

![[Unseen page]]

- ![[Unseen in a list]]

![[boards/unseen-board.canvas]]

![[tags/unseen-tag.yaml#Pipeline]]

![](../../../assets/unseen-photo.png) ![](file:///home/sam/unseen-file.png)

<script>alert("run")</script>

<iframe src="https://evil.example/frame"></iframe>

<img src=x onerror="alert(2)">

[run](javascript:alert(3))`;

  it("is never in any file", async () => {
    const site = await buildSite(one(SECRETS), around());
    const html = textOf(site, "trip-plan/index.html");
    expect(html).toContain("Before  after merger-plan and the plan.");
    expect(all(site)).not.toMatch(/Salary|lawyer|quietly|hidden\/|merger-two|SECRETID|secret-|unseen|evil\.example|<script|onerror|javascript:|\/home\/|kasten:|01ID|\.md\b/i);
  });

  it("is not in what a page has but does not show", async () => {
    const files = ["assets/scan-of-sam-2.png", "assets/wide.png"];
    const body = `![Scan of Sam](../../../assets/scan-of-sam-2.png) and ![Scan of Sam.PNG](../../../assets/wide.png) and ![A wide view](../../../assets/wide.png)

![Scan of Sam](../../../assets/scan-of-sam-2.png "Scan of Sam")

[![](file:///home/sam/unseen-one.png)](https://example.com/a) and [![](../../../../sam/unseen-two.png)](https://example.com/b)

$$
\\nonsense{ % unseen-remark
$$

$x % unseen-in-line$

> [!note] ${"Long words ".repeat(250)}<!-- unseen-in-title --> [plan](../../hidden/unseen-plan.md)

\`\`\`widget
unknown: Thing
  # unseen-note
\`\`\``;
    const site = await buildSite(one(body), around({ files, readAsset: () => Promise.resolve(PNG) }));
    const doc = read(textOf(site, "trip-plan/index.html"));
    expect(all(site)).not.toMatch(/unseen|\/home\/|\.md\b/i);
    expect([...doc.querySelectorAll("img")].map((i) => i.alt)).toEqual(["", "", "A wide view", "Scan of Sam"]);
    // Words that stand on the page are the person's own.
    expect(doc.querySelector("figcaption")?.textContent).toBe("Scan of Sam");
    expect([...doc.querySelectorAll(".body a")].map((a) => a.textContent)).toEqual(["example.com", "example.com"]);
    const what = site.dropped.map((d) => d.what);
    expect(what).toEqual(["Pictures that are not in the vault (2)", "Hidden comments (3)", "A widget that cannot be read"]);
  });

  it("is not in a picture's words when only its file was called so, or in an address on this computer", async () => {
    const files = ["assets/pasted-1.png", "assets/my-secret-name.png"];
    const body = `![Screenshot 2026-12-01 at secret 10.33.22.png](../../../assets/pasted-1.png) and ![My Secret Name](../../../assets/my-secret-name.png)

![My Secret Name.png](../../../assets/my-secret-name.png "My Secret Name.png")

[![](file:///C:/Users/secret/a.png)](https://example.com/a)

[![](C:\\Users\\secret\\b.png)](https://example.com/b) [](file:///C:/Users/secret/c.txt) ![](file:///C:/Users/secret/d.png)`;
    const site = await buildSite(one(body), around({ files, readAsset: () => Promise.resolve(PNG) }));
    expect(all(site)).not.toMatch(/secret/i);
    expect(site.dropped.map((d) => d.what)).toContain("Pictures that are not in the vault (3)");
  });

  it("is told of in the preview: what became plain text, and what was left out", async () => {
    const site = await buildSite(one(SECRETS), around());
    expect(site.plain.map((p) => p.words)).toEqual(["merger-plan", "the plan", "merger-three", "note", "paper", "x", "run"]);
    const what = site.dropped.map((d) => d.what).join("\n");
    for (const words of ["Properties written at the top", "Hidden comments (2)", "“Unseen page”", "“Unseen in a list”", "whiteboard “unseen-board”", "table “unseen-tag”", "Pictures that are not in the vault (2)", "script", "from another site", "HTML"]) expect(what).toContain(words);
  });

  it("has no live view, which is told of: one of a project that goes out is a link to its page", async () => {
    const site = await buildSite(project(home("Hello"), page("Day one", "![[Trip#view:Board]]\n\n![[#view:Today]]\n\nSee [[Trip#view:Tasks|the tasks]].")), around());
    const html = textOf(site, "trip/day-one/index.html");
    expect([...read(html).querySelectorAll(".body a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Trip › Board", "../"], ["the tasks", "../"]]);
    expect(html).not.toMatch(/view:|Today/);
    expect(site.dropped.map((d) => d.what)).toEqual(["The live view “Trip › Board”", "The live view “Today”"]);
  });

  it("stays out of every page that shows another in place", async () => {
    const site = await buildSite(project(home("![[Day one]]\n\n![[Day one#Costs]]"), page("Day one", "Morning <!-- hush -->\n\n## Costs\n\n[[Gone page]] costs\n\n## Later\n\nEvening\n\n![[Trip]]")), around());
    const doc = read(textOf(site, "trip/index.html"));
    const shown = [...doc.querySelectorAll(".embed")].map((e) => e.textContent!.replace(/\s+/g, " "));
    expect(shown[0]).toMatch(/Morning.*Costs.*Later.*Evening/);
    expect(shown[1]).toMatch(/Costs/);
    expect(shown[1]).not.toMatch(/Morning|Evening/);
    const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(all(site)).not.toContain("hush");
  });
});

it("keeps a picture that is a link and stands alone in its paragraph", async () => {
  const site = await buildSite(one("[![A boat](../../../assets/wide.png)](https://example.com/a)"), around());
  const link = read(textOf(site, "trip-plan/index.html")).querySelector(".body a");
  expect(link?.getAttribute("href")).toBe("https://example.com/a");
  expect(link?.querySelector("img")?.alt).toBe("A boat");
});

describe("links", () => {
  const other = { kind: "page", path: "library/packing.md", slug: "packing", title: "Packing", pages: [{ path: "library/packing.md", id: "01PACK", title: "Packing", slug: "", mark: "m" }] } as unknown as PublishedNow;

  it("lead to pages that go out now or are on the site already", async () => {
    const site = await buildSite(project(home("[[Day one]] [[Day one#Costs|money]] [[packing]] [list](kasten:note/01PACK)"), page("Day one", "[[Trip]]\n\n## Costs\n\n[up](../_project.md) [[#Costs]]")), around({ published: [other] }));
    const hrefs = (path: string) => [...read(textOf(site, path)).querySelectorAll(".body a")].map((a) => a.getAttribute("href"));
    expect(hrefs("trip/index.html")).toEqual(["day-one/", "day-one/#h-1", "../packing/", "../packing/"]);
    expect(hrefs("trip/day-one/index.html")).toEqual(["../", "../", "#h-1"]);
    expect(site.plain).toEqual([]);
  });
});

describe("every page", () => {
  it.each(readdirSync(join(FIXTURES, "roundtrip")).filter((name) => name.endsWith(".md")))("has the policy and nothing that runs: %s", async (name) => {
    const body = readFileSync(join(FIXTURES, "roundtrip", name), "utf8").replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
    const site = await buildSite(one(body), around());
    for (const { path, text } of site.files.filter((f) => f.path.endsWith(".html"))) {
      const doc = read(text!);
      const [charset, policy] = doc.head.children;
      expect(charset?.getAttribute("charset"), path).toBe("utf-8");
      expect(policy?.getAttribute("content"), path).toBe(POLICY);
      expect(doc.querySelectorAll("script, iframe, object, embed, form, base, style, [style], svg, meta[http-equiv=refresh]")).toHaveLength(0);
      for (const element of doc.querySelectorAll("*"))
        for (const { name: attribute, value } of element.attributes) {
          expect(attribute).not.toMatch(/^on/);
          if (attribute === "src") expect(value).toMatch(/^(?:\.\.\/)*files\/[0-9a-f]{16}\.[a-z]+$/);
          if (attribute === "href") expect(value).not.toMatch(/^\s*(?!https?:|mailto:|tel:)[a-z][a-z0-9+.-]*:/i);
        }
    }
  });

  it("says little about itself: no dates, no tool, no place in search unless it may be listed", async () => {
    const hidden = textOf(await buildSite(one("Hello there."), around()), "trip-plan/index.html");
    expect(hidden).toContain('<meta name="robots" content="noindex">');
    expect(hidden).not.toMatch(/generator|kastenflow|<time/i);
    const listed = textOf(await buildSite(one("Hello there."), around({ listed: true })), "trip-plan/index.html");
    expect(listed).not.toContain("noindex");
    const doc = read(listed);
    const meta = (name: string) => doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content");
    expect([meta("og:title"), meta("og:description"), meta("description")]).toEqual(["Trip plan", "Hello there.", "Hello there."]);
    expect(meta("og:image")).toMatch(/^https:\/\/sam\.github\.io\/pages\/trip-plan\/files\/[0-9a-f]{16}\.png$/);
  });

  it("draws formulas without a style or a file from elsewhere", async () => {
    const html = textOf(await buildSite(one("$\\color{red}{x^2}$ and\n\n$$\n\\begin{aligned}a&=b\\\\c&=d\\end{aligned}\n$$\n\n$\\href{javascript:alert(1)}{x}$ $\\frac{$"), around()), "trip-plan/index.html");
    expect(html.match(/<math/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).not.toMatch(/ style=|href="javascript/);
  });

  it("has a contents list from four headings on, and the pages of a project in their order", async () => {
    const heads = "## A\n\n## B\n\n### C\n\n## D";
    const site = await buildSite(project(home("Hi"), page("One", heads), page("Under one", "x", { parent: "projects/trip/pages/one.md" }), page("Two", "## A")), around());
    const doc = read(textOf(site, "trip/one/index.html"));
    expect([...doc.querySelectorAll("nav.outline a")].map((a) => a.textContent)).toEqual(["A", "B", "C", "D"]);
    expect(doc.querySelectorAll("details.contents a")).toHaveLength(4);
    expect([...doc.querySelectorAll("nav.pages a")].map((a) => a.textContent!.trim())).toEqual(["Trip", "One", "Under one", "Two"]);
    expect(doc.querySelector("nav.pages [aria-current]")?.textContent).toContain("One");
    expect([...doc.querySelectorAll("nav.around a")].map((a) => a.getAttribute("href"))).toEqual(["../", "../under-one/"]);
    expect(read(textOf(site, "trip/two/index.html")).querySelector(".outline")).toBeNull();
  });
});

describe("a deck", () => {
  it("is a page of its slides as pictures, with their words", async () => {
    const source: PublishSource = { kind: "deck", path: "library/talk.deck", title: "My talk", slug: "my-talk", pages: [page("My talk", "", { path: "library/talk.deck", slug: "" })], leftOut: [] };
    const readAsset = vi.fn(() => Promise.resolve(new Uint8Array()));
    const site = await buildSite(source, around({ readAsset }));
    expect(readAsset).toHaveBeenCalledWith("library/talk.deck");
    const doc = read(textOf(site, "my-talk/index.html"));
    expect([...doc.querySelectorAll("img")].map((i) => i.alt)).toEqual(["Slide 1: Hello. A talk", "Slide 2: The end"]);
    expect(doc.querySelector("details")!.textContent).toContain("Text of this slide");
    expect(site.pictures.map((p) => p.from)).toEqual(["Slide 1", "Slide 2"]);
  });
});

describe("the preview of a page", () => {
  it("holds everything itself and leads nowhere", async () => {
    const site = await buildSite(one("![](../../../assets/wide.png) [web](https://example.com/a)\n\n[^1]\n\n[^1]: Note"), around());
    const html = site.preview("trip-plan/");
    const doc = read(html);
    expect(doc.querySelectorAll("a[href], link, script")).toHaveLength(0);
    expect(doc.querySelector("img")!.src).toMatch(/^data:image\/png;base64,/);
    expect(doc.querySelector("style")!.textContent).toContain(".body");
    expect(html).not.toMatch(/(?:src|href)="(?!data:)/);
    const greek = await buildSite({ ...one("![](../../../assets/wide.png)"), slug: "ταξίδι" }, around());
    expect(read(greek.preview("ταξίδι/")).querySelector("img")!.src).toMatch(/^data:image/);
    expect(() => site.preview("nowhere/")).toThrow();
  });
});

it("shows a chart that stands in a page as a picture with its numbers, and says which other view stays out", async () => {
  const chart: Around["chart"] = async (tag, view) => (view === "Costs" ? { name: `Costs of #${tag}`, svg: "<svg ></svg>", numbers: { columns: ["kind", "Sum"], rows: [["Food", "7.5"]] } } : null);
  const site = await buildSite(one("![[tags/expense.yaml#Costs]]\n\n![[tags/expense.yaml#Table]]\n"), around({ chart }));
  const html = textOf(site, "trip-plan/index.html");
  expect(html).toContain('alt="Chart: Costs of #expense"');
  expect(html).toMatch(/<summary>The numbers<\/summary>[\s\S]*<td[^>]*>7\.5/);
  expect(site.dropped).toEqual([{ page: "Trip plan", what: "The table “expense”" }]);
});
