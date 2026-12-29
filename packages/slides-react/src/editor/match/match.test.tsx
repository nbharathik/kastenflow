import type { DeckEngine, Element, Run, Slide } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { loadEngine, newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { findElement } from "../session/scope.ts";
import { EditorUi } from "../ui-state.ts";
import { contrast } from "./colour.ts";
import { fixPlaces } from "./fix.ts";
import { MatchDialog } from "./MatchDialog.tsx";
import { type Row, isTicked, rowsOf, tickedIn, toggled } from "./rows.ts";
import { type Find, scanSlide } from "./scan.ts";
import { scanSlides } from "./useScan.ts";

beforeAll(loadEngine);
afterEach(cleanup);

const words = (...runs: Run[]) => ({ paragraphs: [{ runs }] });
const at = (x: number, y: number, w = 300, h = 60) => ({ x, y, w, h });
const text = (id: string, x: number, y: number, ...runs: Run[]) => ({ type: "text", id, ...at(x, y), text: words(...runs) }) as Element;

function add(engine: DeckEngine, elements: Element[]): string {
  const slide = engine.apply("add_slide", { layout: "blank" }).output.slide;
  engine.apply("add_elements", { slide, elements });
  return slide;
}

async function open(...slides: Element[][]) {
  const engine = await newDeck("Match");
  const ids = slides.map((elements) => add(engine, elements));
  const session = new EditorSession(engine, new MemoryHost(), { saveDelay: 60_000 });
  session.goTo(ids[0]!);
  const slide = (i = 0): Slide => session.deck.slides.find((s) => s.id === ids[i])!;
  const element = (id: string, i = 0): Element => findElement(slide(i).elements, id)!;
  const rows = (): Row[] => rowsOf(session.deck.slides, new Map(session.deck.slides.map((s) => [s.id, scanSlide(session.deck.theme, s)] as [string, Find[]])));
  return { engine, session, ids, slide, element, rows };
}

const runsOf = (element: Element): Run[] => (element.type === "text" || element.type === "shape" ? element.text!.paragraphs.flatMap((p) => p.runs) : []);
const allWords = (value: unknown): string[] => [...JSON.stringify(value).matchAll(/"t":"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]!);

describe("finding and fixing", () => {
  it("finds nothing in a new deck", async () => {
    const { rows } = await open([text("a", 50, 50, { t: "Plain" })]);
    expect(rows()).toEqual([]);
  });

  it("finds fonts by role, keeps code in a typewriter face and leaves signs alone", async () => {
    const { session, element, rows } = await open([text("a", 50, 50, { t: "One", font: "Comic Sans MS" }, { t: "x = 1", font: "Courier New" }, { t: "\u00fc", font: "Wingdings" }, { t: "own", font: "Inter" })]);
    const { fonts } = session.deck.theme;
    expect(rows().map((row) => [row.from, row.to]).sort()).toEqual([["Comic Sans MS", fonts.body.family], ["Courier New", fonts.code.family], ["Inter", "Inter"]].sort());
    fixPlaces(session, rows().flatMap((row) => row.places));
    expect(runsOf(element("a"))).toEqual([{ t: "One" }, { t: "x = 1", font: "code" }, { t: "\u00fc", font: "Wingdings" }, { t: "own" }]);
    expect(rows()).toEqual([]);
  });

  it("takes the nearest size of the theme for the role", async () => {
    const { session, element, rows } = await open([text("a", 50, 50, { t: "Big", size: 13 }, { t: "Same", size: 14 })]);
    const own = session.deck.theme.textStyles.body!.size;
    engineSize(session, "a", own);
    const found = rows().filter((row) => row.kind === "size");
    expect(found.map((row) => row.from).sort()).toEqual(["13", String(own)].sort());
    fixPlaces(session, found.flatMap((row) => row.places));
    const sizes = Object.values(session.deck.theme.textStyles).flatMap((style) => [style.size, ...(style.levels ?? [])]);
    const [big, same, theme] = runsOf(element("a"));
    expect(sizes).toContain(big!.size);
    expect(same!.size).toBe(14);
    expect(theme).toEqual({ t: "Theme" });
  });

  it("finds colours in words, fills, lines, tables, charts, groups and the background", async () => {
    const elements = [
      { type: "shape", id: "s", shape: "rect", ...at(50, 50), style: { fill: { color: "#ff0000", alpha: 0.5 }, stroke: { color: "#00aa00", width: 3 } }, text: words({ t: "In", color: "#101010" }) },
      { type: "group", id: "g", children: [text("child", 50, 150, { t: "Child", color: "#222222", highlight: "#ffee00" })] },
      { type: "table", id: "t", ...at(400, 50, 400, 100), columns: [200, 200], rows: [{ cells: [{ text: words({ t: "A", font: "Arial" }), fill: { color: "#fafafa" }, borders: { top: { color: "#333333", width: 1 } } }, { text: words({ t: "B" }) }] }] },
      { type: "chart", id: "c", ...at(400, 250, 400, 200), kind: "bar", categories: ["x"], series: [{ name: "a", values: [1], color: "#ff0000" }, { name: "b", values: [2], color: "#fb0000" }] },
    ] as unknown as Element[];
    const { session, slide, element, rows, ids } = await open(elements);
    session.slides.setBackground({ color: "#fdfdfd" }, ids[0]);
    const before = JSON.stringify(session.deck);
    expect(new Set(rows().flatMap((row) => row.places.map((place) => place.find.element)))).toEqual(new Set(["s", "child", "t", "c", null]));
    fixPlaces(session, rows().flatMap((row) => row.places));
    expect(JSON.stringify(slide())).not.toMatch(/#[0-9a-f]{6}/i);
    expect(rows()).toEqual([]);
    expect(allWords(slide())).toEqual(allWords(JSON.parse(before).slides.find((s: Slide) => s.id === ids[0])));
    const [shape, chart] = [element("s"), element("c")];
    expect(shape.style!.fill!.alpha).toBe(0.5);
    expect(shape.style!.stroke!.width).toBe(3);
    // Two series that could be told apart still can.
    expect(chart.type === "chart" && new Set(chart.series.map((one) => session.deck.theme.colors[one.color as "accent1"])).size).toBe(2);
    session.undo();
    expect(JSON.stringify(session.deck)).toBe(before);
  });

  it("never makes words that could be read hard to read, whichever of the two is changed", async () => {
    const shades = ["#ffffff", "#f4f4f4", "#cccccc", "#777777", "#444444", "#101010", "#1a73e8", "#ffd400", "#7a0019", "#0b3d2e"];
    const pairs = shades.flatMap((fill) => shades.map((ink) => ({ fill, ink })));
    for (const theme of ["Light", "Dark", "Serif"]) {
      const engine = await newDeck("Contrast", theme);
      const slide = add(
        engine,
        pairs.map(({ fill, ink }, i) => ({ type: "shape", id: `e${i}`, shape: "rect", ...at((i % 10) * 90, Math.floor(i / 10) * 50, 80, 40), style: { fill: { color: fill } }, text: words({ t: "Words", color: ink }) }) as unknown as Element),
      );
      const deck = engine.deck;
      const colors = deck.theme.colors as unknown as Record<string, string>;
      const finds = scanSlide(deck.theme, deck.slides.find((s) => s.id === slide)!);
      expect(finds.length).toBeGreaterThan(50);
      pairs.forEach(({ fill, ink }, i) => {
        const to = (key: string) => finds.filter((find) => find.element === `e${i}`).flatMap((find) => find.spots).find((spot) => spot.path[0] === key)?.to as string | undefined;
        const [newFill, newInk] = [to("style"), to("text")].map((token) => (token ? colors[token]! : undefined));
        const need = Math.min(4.5, contrast(ink, fill)) - 1e-6;
        for (const ground of [fill, newFill ?? fill]) for (const word of [ink, newInk ?? ink]) expect(contrast(word, ground), `${theme} ${ink} on ${fill}`).toBeGreaterThanOrEqual(need);
      });
    }
  });

  it("leaves what is not ticked byte for byte, lists locked elements unticked, and is one step of undo over slides", async () => {
    const odd = (id: string) => text(id, 50, 50, { t: "Odd", font: "Arial", color: "#ff0000", size: 13 });
    const { session, slide, element, rows } = await open([odd("a"), { ...odd("b"), locked: true } as Element], [odd("c")], [odd("d")]);
    const before = JSON.stringify(session.deck);
    const kept = [JSON.stringify(element("b")), JSON.stringify(slide(2))];
    const places = rows().flatMap((row) => row.places);
    let ticks = new Map<string, boolean>() as ReturnType<typeof toggled>;
    expect(places.filter((place) => !isTicked(ticks, place)).map((place) => place.find.element)).toEqual(["b", "b", "b"]);
    const last = places.filter((place) => place.find.element === "d");
    ticks = toggled(ticks, last);
    fixPlaces(session, tickedIn(ticks, places));
    expect([JSON.stringify(element("b")), JSON.stringify(slide(2))]).toEqual(kept);
    expect(runsOf(element("a"))[0]!.font).toBeUndefined();
    expect(runsOf(element("c", 1))[0]!.font).toBeUndefined();
    session.undo();
    expect(JSON.stringify(session.deck)).toBe(before);
  });

  it("looks through 200 slides in slices", async () => {
    const engine = await newDeck("Long");
    const id = add(engine, Array.from({ length: 12 }, (_, i) => text(`e${i}`, 20 + i * 40, 20 + i * 30, { t: "Words", font: "Arial", color: "#ff0000" })));
    const slide = engine.deck.slides.find((s) => s.id === id)!;
    const slides = Array.from({ length: 200 }, (_, i) => ({ ...slide, id: `s${i}` }));
    let turns = 0;
    const found = await scanSlides(engine.deck.theme, slides, new WeakMap(), () => (turns++, false));
    expect(found?.size).toBe(200);
    // Nobody waits any more: it stops.
    if (turns > 0) expect(await scanSlides(engine.deck.theme, slides, new WeakMap(), () => true)).toBeNull();
  });
});

/** Adds a run that names the size its style has anyway. */
function engineSize(session: EditorSession, id: string, size: number): void {
  const held = findElement(session.slide.elements, id)!;
  session.elements.patch({ text: { paragraphs: [{ runs: [...runsOf(held), { t: "Theme", size }] }] } } as never, [id]);
}

describe("the dialog", () => {
  const odd = (id: string) => text(id, 50, 50, { t: `Words ${id}`, font: "Arial" });

  it("lists, shows, keeps an exception, fixes the rest and takes it back", async () => {
    const { session, element, ids } = await open([odd("a"), text("a2", 50, 200, { t: "More", font: "Arial" })], [odd("b")]);
    let closed = false;
    render(<MatchDialog session={session} ui={new EditorUi()} onClose={() => (closed = true)} />);
    const tree = await screen.findByRole("tree", { name: "Fonts" });
    const row = within(tree).getByRole("treeitem", { name: /Arial, 3 places on 2 slides/ });
    fireEvent.keyDown(row, { key: "Enter" });
    const second = within(tree).getByRole("treeitem", { name: /^Slide 3/ });
    fireEvent.click(within(second).getByRole("button", { name: "Show Slide 3" }));
    expect([session.state.slideId, session.state.selection, closed]).toEqual([ids[1], ["b"], false]);
    act(() => second.focus());
    fireEvent.keyDown(second, { key: " " });
    expect(row.getAttribute("aria-checked")).toBe("mixed");
    fireEvent.click(screen.getByRole("button", { name: "Fix all (2)" }));
    expect(runsOf(element("a"))[0]!.font).toBeUndefined();
    expect(runsOf(element("b", 1))[0]!.font).toBe("Arial");
    // The exception is remembered.
    await waitFor(() => expect(screen.getByRole("treeitem", { name: /Arial, 1 place on 1 slide/ }).getAttribute("aria-checked")).toBe("false"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(runsOf(element("a"))[0]!.font).toBe("Arial");
  });

  it("is about the picked slides when several are picked, and says when everything matches", async () => {
    const { session, ids } = await open([odd("a")], [text("b", 50, 50, { t: "Plain" })], [text("c", 50, 50, { t: "Plain" })]);
    session.selectSlides([ids[1]!, ids[2]!]);
    render(<MatchDialog session={session} ui={new EditorUi()} onClose={() => {}} />);
    expect(await screen.findByText("Everything matches.")).toBeTruthy();
    fireEvent.click(screen.getByText("Whole deck"));
    expect(await screen.findByRole("treeitem", { name: /Arial, 1 place/ })).toBeTruthy();
  });
});
