import { type Element, setReferences } from "@kasten-slides/wasm";
import { afterEach, expect, it } from "vitest";

import { newDeck } from "../test/engine.ts";
import { withCitationsWritten } from "./written-citations.ts";

afterEach(() => setReferences(null));

const cite = (id: string, keys: string[], extra: Record<string, unknown> = {}) => ({ type: "citation", id, x: 64, y: 480, w: 700, h: 30, keys, format: "numbered", ...extra }) as unknown as Element;
const said = (element: Element | undefined): string => (element?.type === "group" ? element.children.map(said).join(" ") : element?.type === "text" ? element.text.paragraphs.flatMap((p) => p.runs.map((run) => run.t)).join("") : "");

it("writes each citation as this window draws it, numbered through the whole deck, and leaves the rest as it is", async () => {
  const engine = await newDeck();
  const [one, two] = [1, 2].map(() => engine.apply("add_slide", { layout: "blank" }).output.slide) as [string, string];
  engine.apply("add_elements", { slide: one, elements: [cite("c1", ["b2015"])] });
  engine.apply("add_elements", { slide: two, elements: [cite("c2", ["a2017", "b2015"]), { type: "group", id: "g", children: [cite("c3", ["a2017"], { y: 300 })] } as unknown as Element] });
  setReferences("@article{a2017, title={First}, author={Ada One}, year={2017}}\n@article{b2015, title={Second}, author={Bo Two}, year={2015}}");
  const deck = engine.deck;
  const written = withCitationsWritten(deck);
  const on = (id: string) => written.slides.find((slide) => slide.id === id)!.elements;
  expect(on(one).map((e) => [e.id, e.type, said(e)])).toEqual([["c1", "group", "[1]"]]);
  expect(said(on(two)[0])).toBe("[2][1]");
  expect(on(two)[1]).toMatchObject({ type: "group", id: "g", children: [{ type: "group", id: "c3" }] });
  // The slide that cites nothing is the same object, and so is a deck that cites nothing: nothing is worked out for it, or sent again.
  expect(written.slides[0]).toBe(deck.slides[0]);
  const plain = (await newDeck()).deck;
  expect(withCitationsWritten(plain)).toBe(plain);
});
