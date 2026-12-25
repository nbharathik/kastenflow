// A chart on a slide keeps the way back to the view it is of, and as a
// picture it needs nothing of the app's style.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { EditorSession, MemoryHost } from "@kasten-slides/react";
import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { beforeAll, beforeEach, expect, it } from "vitest";

import { chartSource } from "../../../slides/chart-source";
import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../workspace/store";
import { chartPicture } from "./picture";
import { savedChart } from "./saved";
import { putOnSlide } from "./to-slide";

const page = (title: string, kind: string, price: number) => `---\ntitle: ${title}\ntags: [expense]\nprops:\n  kind: ${kind}\n  price: ${price}\n---\n`;
const TAG = `name: expense
properties:
  - {key: kind, type: select, options: [Food, Rent]}
  - {key: price, type: number}
views:
  - {name: Costs, type: chart, chart: ring, group_by: kind, measure: sum, value: price}
  - {name: Only food, type: chart, group_by: kind, hide_empty: true, filter: [{key: kind, op: is, value: Food}]}
  - {name: Table, type: table}
`;

let vault: MemoryVault;
beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
});
beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({ "tags/expense.yaml": TAG, "library/a.md": page("Bread", "Food", 3), "library/b.md": page("Flat <1>", "Rent", 700), "library/c.md": page("Tea", "Food", 4.5) });
  await useWorkspace.getState().connect({ client: vault });
});

const chartsOf = (text: string) => {
  const engine = DeckEngine.open(text);
  const charts = engine.deck.slides.flatMap((s) => s.elements).filter((e) => e.type === "chart");
  engine.dispose();
  return charts;
};

it("finds a saved chart by its tag and name, with its filters", async () => {
  expect((await savedChart(vault, "Expense", "only food"))?.data.spots.map((s) => [s.label, s.notes.length])).toEqual([["Food", 2]]);
  expect(await savedChart(vault, "expense", "Table")).toBeNull();
  expect(await savedChart(vault, "gone", "Costs")).toBeNull();
});

it("becomes a real chart on a new slide, and the slides say when its numbers have changed", async () => {
  const from = { tag: "expense", view: "Costs" };
  const { data } = (await savedChart(vault, from.tag, from.view))!;
  const path = await putOnSlide(vault, null, { data, title: "Costs", from });
  await putOnSlide(vault, path, { data, title: "Costs again", from: null });
  const { text } = await vault.deck(path);
  const [linked, plain] = chartsOf(text);
  expect(linked).toMatchObject({ kind: "pie", categories: ["Food", "Rent"], series: [{ values: [7.5, 700] }], source: { kind: "table", tag: "expense", view: "Costs" } });
  expect(plain).not.toHaveProperty("source.kind");

  const session = new EditorSession(DeckEngine.open(text), Object.assign(new MemoryHost(), chartSource(vault)));
  const { pageNews } = await import("../../../../../../packages/slides-react/src/editor/sources/news.ts");
  expect(await pageNews(session)).toBeNull();
  await vault.updateProps("library/a.md", { price: 5 });
  await useWorkspace.getState().refresh();
  expect(await pageNews(session)).toMatchObject({ text: "The numbers of 1 chart have changed", chart: { id: linked!.id } });
});

it("is a picture that stands by itself", async () => {
  for (const name of ["Costs", "Only food"]) {
    const svg = chartPicture((await savedChart(vault, "expense", name))!.data, "Costs <all>")!;
    expect(new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror")).toBeNull();
    expect(svg).toContain("Costs &lt;all&gt;");
    expect(svg).toContain("Food");
    expect(svg).not.toContain("var(--");
  }
});
