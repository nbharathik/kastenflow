import { describe, expect, it } from "vitest";

import { choices, doc, project, setOf } from "../sample.test-kit";
import type { OutFile } from "../types";
import { documentParts } from "./document";
import { rangesOf } from "./fonts";
import { slugOf, write } from "./index";

const page = (file: OutFile) => new DOMParser().parseFromString(new TextDecoder().decode(file.bytes), "text/html");

describe("a page as one file", () => {
  it("holds everything the page does, runs nothing and asks for nothing", async () => {
    const out = await write(setOf(), choices(), {});
    expect(out.files.map((f) => f.name)).toEqual(["Trip plan.html"]);
    const html = page(out.files[0]!);
    expect(html.documentElement.lang).toBe("en");
    expect(html.title).toBe("Trip plan");
    expect(html.querySelector("meta[http-equiv]")!.getAttribute("content")).toMatch(/^default-src 'none'/);
    expect(html.querySelectorAll("script,link,iframe,object")).toHaveLength(0);
    for (const element of html.querySelectorAll("*")) {
      for (const { name, value } of element.attributes) {
        expect(name).not.toMatch(/^on/);
        if (name === "src") expect(value).toMatch(/^data:image\/png;base64,/);
        if (name === "href" && value.startsWith("#")) expect(html.getElementById(value.slice(1)), value).toBeTruthy();
      }
    }
    for (const what of [".title", ".facts", ".head-icon", "h3", "li.task input[checked]", "ol[start='3']", "blockquote", ".callout-blue", "details.callout", ".toggle", ".column[style='flex-grow:60']", "pre .cm-code-keyword", "div.math .katex", "hr", "td.align-right", ".bookmark", "figure img[width='708'][height='236']", "figcaption", ".footnotes", ".color-red", ".background-yellow", ".cite"]) expect(html.querySelector(what), what).toBeTruthy();
  });

  it("ties a comment to its words, and says the section of one without", async () => {
    const html = page((await write(setOf(), choices(), {})).files[0]!);
    const mark = html.querySelector(".comment-ref")!;
    expect(mark.previousSibling!.textContent).toMatch(/and the next$/);
    expect([...html.querySelectorAll(".comments li")].map((li) => li.textContent)).toEqual([expect.stringMatching(/^“the next” Which bus\?/), "Second: Add a map · Ada"]);
    expect(page((await write(setOf(), choices({ comments: false, facts: false }), {})).files[0]!).querySelector(".comments,.comment-ref,.facts")).toBeNull();
  });
});

describe("a project as a folder", () => {
  it("has a list, a file for each page, and links that arrive", async () => {
    const out = await write(project(), choices(), {});
    expect(out.name).toBe("Spring");
    expect(out.files.map((f) => f.name)).toEqual(["index.html", "spring.html", "trip-plan.html", "packing.html", "trip-plan-2.html", "assets/page.css", "assets/map.png"]);
    const files = new Map(out.files.map((f) => [f.name, f]));
    for (const file of out.files.filter((f) => f.name.endsWith(".html"))) {
      for (const element of page(file).querySelectorAll("[href],[src]")) {
        const address = element.getAttribute("href") ?? element.getAttribute("src")!;
        if (/^https:/.test(address)) continue;
        const [name = "", id] = address.split("#");
        const to = files.get(decodeURIComponent(name) || file.name);
        expect(to, `${file.name}: ${address}`).toBeTruthy();
        if (id) expect(page(to!).getElementById(id), `${file.name}: ${address}`).toBeTruthy();
      }
    }
    expect(page(files.get("index.html")!).querySelector("ul ul ul a")!.textContent).toBe("🧭 Packing");
  });

  it("names files for people", () => {
    expect(["Trip: plan?", "Æbler & pærer", "???", "CON"].map(slugOf)).toEqual(["trip-plan", "æbler-pærer", "page", "con_"]);
  });
});

describe("paper", () => {
  it("stands open, with every page's ids its own", async () => {
    const { body } = await documentParts(project(), choices(), { for: "paper" });
    const html = new DOMParser().parseFromString(body, "text/html");
    expect(html.querySelectorAll("details:not([open])")).toHaveLength(0);
    const ids = [...html.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const link of html.querySelectorAll("a[href^='#']")) expect(ids).toContain(link.getAttribute("href")!.slice(1));
  });

  it("lets a very long word in a table break, and only there", async () => {
    const long = "a".repeat(40);
    const { body } = await documentParts(setOf([doc({ comments: [] }, `${long}\n\n| ${long} |\n|---|\n| b |`)]), choices(), { for: "paper" });
    expect(body.split("<wbr>")).toHaveLength(4);
    expect(body).toContain(`<p>${long}</p>`);
  });
});

it("reads which characters a font holds", () => expect(rangesOf("U+0000-00FF, U+0131, U+4??")).toEqual([[0, 255], [0x131, 0x131], [0x400, 0x4ff]]));
