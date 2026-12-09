// The deck builder that lives inside the sandbox's frame (`deck-kit.js`), run here as a plain script the way the frame runs it, with
// the five starter scripts the app ships (read from the file that holds them) run against it. What a script returns is only data,
// which the app checks again, so these tests pin the data: the slides and elements it makes are in the shapes the deck tools take.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const sources = import.meta.glob("../../../generator-kit/*.js", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const source = (name: string): string => {
  const found = Object.entries(sources).find(([path]) => path.endsWith(`/${name}`));
  if (!found) throw new Error(`no ${name} in the generator kit`);
  return found[1];
};

interface Slide {
  layout: string;
  slots?: Record<string, string>;
  image?: unknown;
  elements?: Record<string, unknown>[];
  notes?: string;
}
interface Handle {
  spec: Slide;
  table(rows: unknown, opts?: Record<string, unknown>): Handle;
  chart(data: unknown, opts?: Record<string, unknown>): Handle;
  image(path: string, alt?: string): Handle;
}
interface Heading {
  level: number;
  title: string;
  lines: string[];
}
interface DeckKit {
  slide(layout: string, fields?: Record<string, unknown>): Handle;
  chart(data: unknown, opts?: Record<string, unknown>): Record<string, unknown> & { series: Record<string, unknown>[] };
  table(rows: unknown, opts?: Record<string, unknown>): Record<string, unknown> & { rows: unknown[]; columns: number[] };
  headings(text: string): Heading[] & { intro: string[] };
  done(): { slides: Slide[] };
}
interface Kit {
  theme: Record<string, string>;
  csv(text: string): Record<string, string | number>[];
}

function kits(): { kit: Kit; deck: DeckKit } {
  const frame: { createKit?: (theme: Record<string, string>) => Kit; createDeckKit?: (theme: Record<string, string>) => DeckKit } = {};
  new Function("window", source("kit.js"))(frame);
  new Function("window", source("deck-kit.js"))(frame);
  const kit = frame.createKit!({});
  return { kit, deck: frame.createDeckKit!(kit.theme) };
}
const deckKit = (): DeckKit => kits().deck;

describe("deck.headings", () => {
  it("does not take a # line inside a fenced code block for a heading, and keeps the block whole", () => {
    const text = ["# Setup", "Install it.", "```bash", "# install the tool", "", "npm install", "```", "## Next", "- done"].join("\n");
    const found = deckKit().headings(text);
    expect(found.map((h) => h.title)).toEqual(["Setup", "Next"]);
    expect(found[0]!.lines).toEqual(["Install it.", "```bash", "# install the tool", "", "npm install", "```"]);
    expect(found[1]!.lines).toEqual(["done"]);
  });

  it("handles ~~~ fences and a longer fence that closes with its own length", () => {
    const text = ["# A", "~~~yaml", "# not a heading", "~~~", "````md", "# nor this", "````", "# B"].join("\n");
    expect(deckKit().headings(text).map((h) => h.title)).toEqual(["A", "B"]);
  });

  it("keeps the words before the first heading as the list's intro instead of dropping them", () => {
    const found = deckKit().headings("Some words first.\n\n- a point\n# Then a heading\nbody");
    expect(found.intro).toEqual(["Some words first.", "a point"]);
    expect(found).toHaveLength(1);
    expect(found[0]!.lines).toEqual(["body"]);
  });
});

describe("deck.slide", () => {
  it("makes a list into bullets, leaves a numbered item and a code fence as they are", () => {
    const deck = deckKit();
    deck.slide("title-body", { title: "Steps", body: ["1. Install", "2) Run", "- bullet", "plain", "```sh", "# comment", "ls", "```"] });
    expect(deck.done().slides[0]!.slots!["body"]).toBe(["1. Install", "2) Run", "- bullet", "- plain", "```sh", "# comment", "ls", "```"].join("\n"));
  });

  it("takes a picture's path as {src}, and a picture given as {src, alt} as it is", () => {
    const deck = deckKit();
    deck.slide("title-image", { title: "A", image: "assets/x.png" });
    deck.slide("title-image", { title: "B", image: { src: "assets/y.png", alt: "Why" } });
    const [a, b] = deck.done().slides;
    expect(a!.image).toEqual({ src: "assets/x.png" });
    expect(b!.image).toEqual({ src: "assets/y.png", alt: "Why" });
    expect(a!.slots).toEqual({ title: "A" });
  });
});

describe("deck.chart", () => {
  const data = { categories: ["Q1", "Q2"], series: [{ name: "Sales", values: [1, 2] }] };

  it("makes every kind set_chart_data knows: the plain kind the element has, and the mark, stack and hole its spec adds", () => {
    const deck = deckKit();
    // A scatter chart's first column is numbers (the horizontal place of each point); the others' are names.
    const of = (kind: string) => deck.chart(kind === "scatter" ? { categories: ["1", "2"], series: data.series } : data, { kind }) as Record<string, unknown>;
    expect([of("column")["kind"], of("bar")["kind"], of("line")["kind"], of("pie")["kind"]]).toEqual(["bar", "bar", "line", "pie"]);
    expect(of("column")["spec"]).toBeUndefined();
    expect(of("stackedColumn")).toMatchObject({ kind: "bar", spec: { mark: "bar", encoding: { y: { stack: true } } } });
    expect(of("area")).toMatchObject({ kind: "line", spec: { mark: "area" } });
    expect(of("stackedArea")).toMatchObject({ kind: "line", spec: { mark: "area", encoding: { y: { stack: true } } } });
    expect(of("doughnut")).toMatchObject({ kind: "pie", spec: { mark: "arc", innerRadius: 0.5 } });
    expect(of("scatter")).toMatchObject({ kind: "line", spec: { mark: "point" } });
    expect(of("combo")).toMatchObject({ kind: "bar" });
    expect(of("Stacked-Column")).toMatchObject({ spec: { mark: "bar" } });
    expect(() => of("radar")).toThrow(/column, stackedColumn, line, area, stackedArea, pie, doughnut, scatter or combo, not radar/);
  });

  it("reads the numbers of a scatter chart's first column as the horizontal ones, and the lines of a combo", () => {
    const deck = deckKit();
    const scatter = deck.chart({ categories: ["1", "2.5"], series: [{ name: "y", values: [3, 4] }] }, { kind: "scatter" });
    expect(scatter.series[0]).toMatchObject({ name: "y", values: [3, 4], x: [1, 2.5] });
    const combo = deck.chart({ categories: ["a"], series: [{ name: "Sales", values: [1] }, { name: "Trend", values: [2] }] }, { kind: "combo", lines: ["Trend"] });
    expect(combo.series.map((s) => s["mark"])).toEqual(["bar", "line"]);
  });

  it("reads numbers written as text in every form of data, and says what is wrong instead of crashing", () => {
    const deck = deckKit();
    const text = deck.chart({ categories: ["a", "b"], series: [{ name: "S", values: ["1", " 2.5 "] }] });
    expect(text.series[0]!["values"]).toEqual([1, 2.5]);
    expect(deck.chart({ labels: ["a"], values: ["7"] }).series[0]!["values"]).toEqual([7]);
    expect(deck.chart([["", "S"], ["a", "3"]]).series[0]!["values"]).toEqual([3]);
    expect(() => deck.chart({ categories: ["a"], series: [{ name: "S" }] })).toThrow(/series 1 needs values/);
    expect(() => deck.chart({ categories: ["a"], series: [null] })).toThrow(/series 1 needs values/);
    expect(() => deck.chart({ categories: ["a"], series: [{ name: "S", values: ["x"] }] })).toThrow(/must be numbers: x/);
    expect(() => deck.chart({ categories: ["a"], series: [{ name: "S", values: [""] }] })).toThrow(/must be numbers/);
    expect(() => deck.chart([["", "S"], ["a", ""]])).toThrow(/must be numbers/);
    expect(() => deck.chart("nope")).toThrow(/chart needs/);
  });

  it("carries the title, axis words, number format, legend and alt text into the element", () => {
    const element = deckKit().chart(data, { kind: "line", title: "Sales", xTitle: "Quarter", yTitle: "Units", format: "#,##0", legend: false, labels: false });
    expect(element).toMatchObject({ title: "Sales", legend: false, labels: false, alt: "Sales", spec: { encoding: { x: { title: "Quarter" }, y: { title: "Units", format: "#,##0" } } } });
  });
});

describe("deck.table", () => {
  it("takes lists of cells, or objects whose keys (in the order they first appear) are the header", () => {
    const deck = deckKit();
    const objects = deck.table([{ a: 1 }, { a: 2, b: 3 }]);
    expect(objects.rows).toHaveLength(3);
    expect(objects.columns).toHaveLength(2);
    expect(deck.table([["h1", "h2"], [1, 2]]).rows).toHaveLength(2);
    expect(() => deck.table([])).toThrow(/list of rows/);
    expect(() => deck.table([1, 2])).toThrow(/row 1/);
    expect(() => deck.table([["a"], { a: 1 }])).toThrow(/all lists of cells or all objects/);
  });
});

/** The starters, as the file that holds them has them (the text of each constant, without the Rust escapes). */
function starters(): Record<string, string> {
  const file = join(import.meta.dirname, "../../../../../crates/slides-core/src/agent/script_starters.rs");
  const text = readFileSync(file, "utf8");
  const found: Record<string, string> = {};
  for (const match of text.matchAll(/const ([A-Z_]+): &str = "((?:[^"\\]|\\[\s\S])*)";/g)) found[match[1]!] = match[2]!.replace(/\\(["\\])/g, "$1");
  const names: Record<string, string> = { headings: "HEADINGS", "results-table": "RESULTS_TABLE", chart: "CHART", agenda: "AGENDA", thanks: "THANKS" };
  return Object.fromEntries(Object.entries(names).map(([name, constant]) => [name, found[constant] ?? ""]));
}

async function runScript(code: string, inputs: Record<string, string>): Promise<Slide[]> {
  const { kit, deck } = kits();
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => (...call: unknown[]) => Promise<{ done(): { slides: Slide[] } } | { slides: Slide[] }>;
  const result = await new AsyncFunction("kit", "inputs", "theme", "deck", code)(kit, inputs, kit.theme, deck);
  return ("done" in result ? result.done() : result).slides;
}

describe("the starter scripts", () => {
  const all = starters();
  const NOTE = "# Intro\n- one\n- two\n## Details\nSome words\n```py\n# a comment\n```\n### Deeper\nmore";
  const CSV = "name,score\nAda,3\nBen,5\nCy,8\nDee,2\nEd,9\nFay,4\nGus,1\nHal,7\nIvy,6\nJo,5\nKit,2\nLou,8";

  it("are all there, and each ends by returning the deck", () => {
    for (const name of ["headings", "results-table", "chart", "agenda", "thanks"]) expect(all[name], name).toContain("return deck.done();");
  });

  it("headings: one slide for each heading of a note, code comments are not headings", async () => {
    const slides = await runScript(all["headings"]!, { page: NOTE });
    expect(slides.map((s) => s.slots!["title"])).toEqual(["Intro", "Details", "Deeper"]);
    expect(slides[1]!.slots!["body"]).toContain("```py\n# a comment\n```");
  });

  it("results-table: a table of ten rows to a slide", async () => {
    const slides = await runScript(all["results-table"]!, { results: CSV });
    expect(slides.map((s) => s.slots!["title"])).toEqual(["Results", "Results, continued"]);
    const [first, second] = slides.map((s) => s.elements![0]!);
    expect(first).toMatchObject({ type: "table", headerRow: true });
    expect((first!["rows"] as unknown[]).length).toBe(11);
    expect((second!["rows"] as unknown[]).length).toBe(3);
  });

  it("chart: a bar chart of the first two columns, with numbers", async () => {
    const [slide] = await runScript(all["chart"]!, { data: CSV });
    expect(slide!.elements![0]).toMatchObject({ type: "chart", kind: "bar", title: "score" });
    const series = slide!.elements![0]!["series"] as { values: number[] }[];
    expect(series[0]!.values.slice(0, 3)).toEqual([3, 5, 8]);
  });

  it("chart: a CSV with no rows says so, not a confusing error about undefined", async () => {
    for (const data of ["name,score", ""]) await expect(runScript(all["chart"]!, { data }), JSON.stringify(data)).rejects.toThrow(/no rows to chart/);
  });

  it("agenda: the main headings of a note as bullets", async () => {
    const [slide] = await runScript(all["agenda"]!, { page: NOTE });
    expect(slide!.slots).toEqual({ title: "Agenda", body: "- Intro\n- Details" });
  });

  it("thanks: a closing slide", async () => {
    const [slide] = await runScript(all["thanks"]!, {});
    expect(slide).toEqual({ layout: "title-only", slots: { title: "Thank you" } });
  });
});
