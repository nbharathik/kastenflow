import type { Deck, DeckEngine, Element, Slide } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { localRehearsals } from "../../present/rehearsal-store.ts";
import { ManualScheduler } from "../lint/test-kit.ts";
import { LintService } from "../lint/service.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { BeforePanel } from "./BeforePanel.tsx";
import { fixFor, wordsOf } from "./fixes.ts";
import type { Finding, Kind } from "./kinds.ts";
import { BeforeList, type BeforeOptions } from "./list.ts";
import { sharpness } from "./rules.ts";
import { talkTime } from "./talk-time.ts";

// A test page lays nothing out, so every word would come out as small as nothing: the engine's estimate is used, as in a page that cannot measure.
vi.mock("../lint/measure.ts", () => ({ measurerReady: () => false, loadMeasurer: () => Promise.reject(new Error("no layout here")), measureProbes: () => ({}) }));

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const words = (id: string, t: string, run = {}, box = {}): Element => ({ type: "text", id, x: 60, y: 60, w: 600, h: 120, ...box, text: { paragraphs: [{ runs: [{ t, ...run }] }] } }) as Element;
const long = "One sentence that goes on for a while so that it needs some lines. ".repeat(4).trim();

interface Kit {
  session: EditorSession;
  list: BeforeList;
  lint: LintService;
  clock: ManualScheduler;
  host: MemoryHost;
  settle(): Promise<void>;
  of(kind: Kind): Finding[];
}

/** A deck with one blank slide for each list of elements, after a cover that is hidden. */
async function open(slides: Element[][], options: BeforeOptions = {}, prepare?: (host: MemoryHost, engine: DeckEngine) => void): Promise<Kit> {
  const engine = await newDeck("Talk");
  engine.apply("set_slide_flags", { ids: [engine.deck.slides[0]!.id], hidden: true });
  for (const elements of slides) {
    engine.apply("add_slide", { layout: "blank" });
    if (elements.length > 0) engine.apply("add_elements", { slide: engine.deck.slides.at(-1)!.id, elements });
  }
  const host = new MemoryHost();
  prepare?.(host, engine);
  const session = new EditorSession(engine, host, { saveDelay: 60_000 });
  const clock = new ManualScheduler();
  const lint = new LintService(session, { scheduler: clock, background: false });
  const list = new BeforeList(session, { scheduler: clock, lint, look: async () => ({ there: true }), ...options });
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) {
      await act(async () => {
        clock.settle();
        await Promise.resolve();
        await Promise.resolve();
      });
    }
  };
  return { session, list, lint, clock, host, settle, of: (kind) => list.getSnapshot().findings.filter((finding) => finding.kind === kind) };
}

/** What a fix may never do: lose a word, or need more than one undo to be as if it never was. */
function fixesInOneStep(session: EditorSession, fix: () => void): Deck {
  const before = session.core.save();
  const said = session.deck.slides.map(wordsOf);
  fix();
  const after = session.deck;
  expect(session.core.save()).not.toBe(before);
  expect(after.slides.map(wordsOf)).toEqual(said);
  session.undo();
  expect(session.core.save()).toBe(before);
  session.redo();
  return after;
}

const runOf = (slide: Slide, id: string) => (slide.elements.find((e) => e.id === id) as Extract<Element, { type: "text" }>).text.paragraphs[0]!.runs[0]!;

describe("the fixes", () => {
  it("makes small text large enough where it still fits, and leaves it alone where it does not", async () => {
    const { session, list, settle, of } = await open([[words("small", "Small words", { size: 9 })], [words("tight", long, { size: 9 }, { w: 300, h: 70 })]]);
    list.retain();
    await settle();
    expect(of("small-text").map((f) => f.element)).toEqual(["small", "tight"]);
    expect([...list.getSnapshot().fixable]).toEqual([of("small-text")[0]!.key]);
    const deck = fixesInOneStep(session, () => expect(list.fix(of("small-text"))).toBe(1));
    expect(runOf(deck.slides[1]!, "small").size).toBe(14);
    expect(runOf(deck.slides[2]!, "tight").size).toBe(9);
  });

  it("gives text that cannot be read the nearest colour of the theme that can, and other words keep theirs", async () => {
    const two = { type: "text", id: "two", x: 60, y: 60, w: 600, h: 120, text: { paragraphs: [{ runs: [{ t: "Faint ", color: "#d8d8d8" }, { t: "strong", color: "#000000" }] }] } } as Element;
    const { session, list, settle, of } = await open([[two], [words("marked", "On a marker", { color: "#ffffff", highlight: "#000000" })]]);
    list.retain();
    await settle();
    const deck = fixesInOneStep(session, () => expect(list.fix(of("contrast"))).toBe(1));
    const runs = (deck.slides[1]!.elements[0] as typeof two & { text: { paragraphs: { runs: { color: string }[] }[] } }).text.paragraphs[0]!.runs;
    expect(deck.theme.colors).toHaveProperty(runs[0]!.color);
    expect(runs[1]!.color).toBe("#000000");
    await settle();
    // White words on a black marker are fine to look at: what lint compares them with is not what is behind them.
    expect(of("contrast").map((f) => f.element)).toEqual(["marked"]);
  });

  it("makes text shrink to fit its box only while it can still be read", async () => {
    const { session, list, settle, of } = await open([[words("over", long, { size: 24 }, { w: 620, h: 150 })], [words("hopeless", long.repeat(5), { size: 24 }, { w: 300, h: 60 })]]);
    list.retain();
    await settle();
    expect(of("overflow").map((f) => f.element)).toEqual(["over", "hopeless"]);
    const deck = fixesInOneStep(session, () => expect(list.fix(of("overflow"))).toBe(1));
    expect((deck.slides[1]!.elements[0] as { text: { fit?: string } }).text.fit).toBe("shrink");
  });

  it("takes empty boxes away, but never one that somebody described, commented on or locked", async () => {
    const empty = (id: string, more = {}): Element => ({ ...words(id, ""), ...more }) as Element;
    const { session, list, settle, of } = await open([[words("full", "Kept"), empty("a"), empty("said", { alt: "The plan" }), empty("held", { locked: true })], [empty("b")]]);
    list.retain();
    await settle();
    expect(of("empty-slot")).toHaveLength(4);
    const deck = fixesInOneStep(session, () => expect(list.fix(of("empty-slot"))).toBe(2));
    expect(deck.slides.slice(1).map((slide) => slide.elements.map((e) => e.id))).toEqual([["full", "said", "held"], []]);
  });

  it("offers nothing for what a person has to decide", async () => {
    const { session } = await open([[words("t", long)]]);
    const slide = session.deck.slides[1]!.id;
    for (const kind of ["too-much", "link", "font", "sharp", "missing-picture"] as const) expect(fixFor(session.deck, { key: "", kind, slide, element: "t", detail: "" })).toBeNull();
  });
});

describe("the list", () => {
  it("follows the deck while it is wanted, and does no work after that", async () => {
    const { session, list, clock, settle, of } = await open([[words("t", "Words", { size: 9 })]]);
    const stop = list.retain();
    await settle();
    expect(list.getSnapshot().looked).toBe(true);
    expect(of("small-text")).toHaveLength(1);
    session.core.apply("set_slide_flags", { ids: [session.deck.slides[1]!.id], hidden: true });
    await settle();
    expect(of("small-text"), "a hidden slide is not shown to anyone").toEqual([]);
    stop();
    session.core.apply("set_slide_flags", { ids: [session.deck.slides[1]!.id], hidden: false });
    expect(clock.timers).toEqual([]);
    expect(clock.idles).toEqual([]);
    list.retain();
    await settle();
    expect(of("small-text")).toHaveLength(1);
  });

  it("does one slide at a time when there is little idle time", async () => {
    const { list, clock } = await open(Array.from({ length: 6 }, (_, i) => [words(`t${i}`, "Words", { size: 9 })]));
    list.retain();
    let turns = 0;
    for (; turns < 200 && !(list.getSnapshot().looked && list.getSnapshot().fixable.size === 6); turns++) {
      clock.advance(1000);
      clock.runIdle(1, 1);
      await Promise.resolve();
    }
    expect(list.getSnapshot().fixable.size).toBe(6);
    expect(turns).toBeGreaterThan(12);
  });

  it("finds pictures that are gone or soft and pages that are gone, and asks the web only when told to", async () => {
    const picture = (id: string, src: string): Element => ({ type: "image", id, src, alt: "A picture", x: 0, y: 0, w: 960, h: 540 }) as Element;
    const reach = vi.fn(async () => false);
    const { list, settle, of } = await open(
      [[picture("gone", "assets/gone.png")], [picture("soft", "assets/soft.png")], [picture("fine", "assets/fine.png"), words("t", "To a page", { link: "page:old.md" })], [{ type: "embed", id: "web", url: "https://example.com/", x: 0, y: 0, w: 400, h: 300 } as Element]],
      { reach, look: async (path) => (path.includes("gone") ? { there: false } : { there: true, width: path.includes("soft") ? 320 : 1920, height: path.includes("soft") ? 180 : 1080 }) },
      (host) => Object.assign(host, { listPages: async () => [{ path: "new.md", title: "New" }] }),
    );
    list.retain();
    await settle();
    expect(of("missing-picture").map((f) => f.element)).toEqual(["gone"]);
    expect(of("sharp").map((f) => f.element)).toEqual(["soft"]);
    expect(of("link").map((f) => f.detail)).toEqual(["“old.md” is not in your notes any more"]);
    expect(reach).not.toHaveBeenCalled();
    expect(list.getSnapshot().web).toEqual({ waiting: 1, looking: false });
    await list.lookAtWeb();
    expect(reach).toHaveBeenCalledTimes(1);
    expect(of("web")).toHaveLength(1);
    expect(list.getSnapshot().web.waiting).toBe(0);
  });

  it("measures sharpness by what is left of a cropped picture", () => {
    expect(sharpness({ width: 1920, height: 1080 }, { w: 960, h: 540 }, null, 960)).toBe(1);
    expect(sharpness({ width: 1920, height: 1080 }, { w: 960, h: 540 }, { left: 0.5, right: 0, top: 0, bottom: 0 }, 960)).toBe(0.5);
  });

  it("leaves a finding out for this deck once it is left, and lists it again when asked", async () => {
    const first = await open([[words("t", "Words", { size: 9 })]]);
    first.list.retain();
    await first.settle();
    first.list.leave(first.of("small-text"));
    expect(first.of("small-text")).toEqual([]);
    expect(first.list.getSnapshot().left).toBe(1);
    const again = new BeforeList(first.session, { scheduler: first.clock, lint: first.lint });
    again.retain();
    await first.settle();
    expect(again.getSnapshot().left, "kept in this browser").toBe(1);
    again.showLeft();
    expect(again.getSnapshot().findings.some((f) => f.kind === "small-text")).toBe(true);
  });
});

describe("how long the talk takes", () => {
  const slide = (id: string, more = {}): Slide => ({ id, layout: "blank", elements: [], ...more }) as Slide;
  const run = (slides: Record<string, number>) => ({ deckId: "d", revision: "", at: 1, totalMs: 0, slides: Object.entries(slides).map(([id, ms]) => ({ id, ms, visits: 1, steps: [] })) });

  it("goes by the last rehearsal, and says where it is a guess", () => {
    const slides = [slide("a"), slide("b", { notes: "word ".repeat(260) }), slide("c", { hidden: true }), slide("d", { backup: true })];
    expect(talkTime(slides, [run({ a: 1000, b: 1000 }), run({ a: 240_000, b: 300_000, c: 900_000 })])).toBe("About 9 minutes, from your last rehearsal");
    expect(talkTime(slides, [run({ a: 60_000 })])).toBe("About 3 minutes, partly from your last rehearsal, the rest a guess");
    expect(talkTime(slides, [])).toBe("About 2 minutes, a guess from your notes and words");
    expect(talkTime([slide("a")], [])).toBe("Less than a minute, a guess from the words on your slides");
    expect(talkTime([slide("a", { hidden: true })], [])).toBeNull();
  });

  it("reads the rehearsals the host keeps", async () => {
    const { session, list, settle } = await open([[words("t", "Words")]]);
    await localRehearsals().save({ ...run({ [session.deck.slides[1]!.id]: 540_000 }), deckId: session.deck.id });
    list.retain();
    await settle();
    expect(list.getSnapshot().time).toBe("About 9 minutes, from your last rehearsal");
  });
});

describe("the panel", () => {
  async function show(slides: Element[][]) {
    const kit = await open(slides);
    const ui = new EditorUi();
    const present = vi.fn();
    ui.actions = { present };
    render(<BeforePanel session={kit.session} ui={ui} list={kit.list} />);
    await kit.settle();
    return { ...kit, ui, present };
  }
  const row = (name: RegExp) => screen.getByRole("button", { name });

  it("says in one line that all is well, with Present beside it", async () => {
    const { present } = await show([[words("t", "Words")]]);
    expect(screen.getByRole("status").textContent).toBe("Ready to present");
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    expect(present).toHaveBeenCalledWith("start");
  });

  it("unfolds a kind to its slides, shows one, and puts all right as one step", async () => {
    const { session, settle } = await show([[words("a", "First", { size: 9 })], [words("b", "Second", { size: 9 })]]);
    const before = session.core.save();
    fireEvent.click(row(/Text on 2 slides is too small for the back row/));
    fireEvent.click(screen.getByRole("button", { name: "Show slide 3, Second" }));
    expect(session.state.slideId).toBe(session.deck.slides[2]!.id);
    expect(session.state.selection).toEqual(["b"]);
    act(() => screen.getByRole("button", { name: "Fix all" }).focus());
    fireEvent.click(screen.getByRole("button", { name: "Fix all" }));
    expect(screen.getByRole("status").textContent).toBe("Ready to present");
    expect(document.activeElement?.className).toBe("ks-bp");
    await settle();
    expect(screen.getByRole("status").textContent).toBe("Ready to present");
    act(() => session.undo());
    expect(session.core.save()).toBe(before);
    await settle();
    expect(row(/Text on 2 slides/)).toBeTruthy();
  });

  it("has one line for a slide, and shows, fixes and leaves all that was found there together", async () => {
    const { session, settle } = await show([[words("a", "First", { size: 9 }), words("b", "Second", { size: 9 }, { y: 200 }), words("c", "Third", { size: 9 }, { y: 350 })]]);
    const before = session.core.save();
    fireEvent.click(row(/Text on 1 slide is too small/));
    expect(screen.queryByRole("button", { name: "Fix all" }), "the line does it").toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show slide 2, First, Second, Third" }));
    expect(session.state.selection).toEqual(["a", "b", "c"]);
    fireEvent.click(screen.getByRole("button", { name: "Fix slide 2, First, Second, Third" }));
    expect(["a", "b", "c"].map((id) => runOf(session.deck.slides[1]!, id).size)).toEqual([14, 14, 14]);
    act(() => session.undo());
    expect(session.core.save()).toBe(before);
    await settle();
    fireEvent.click(row(/Text on 1 slide/));
    fireEvent.click(screen.getByRole("button", { name: /^Leave slide 2/ }));
    expect(screen.getByRole("status").textContent).toBe("Ready to present");
    expect(screen.getByText("3 left as they are")).toBeTruthy();
  });

  it("names things that are called the same once, with their number", async () => {
    await show([[words("t", "Words"), words("a", ""), words("b", "", {}, { y: 300 })]]);
    fireEvent.click(row(/1 slide has empty boxes/));
    expect(screen.getByRole("button", { name: "Fix slide 2, Text box (2)" })).toBeTruthy();
  });

  it("describes the pictures of a slide one after the other", async () => {
    const picture = (id: string, x: number): Element => ({ type: "image", id, src: `assets/${id}.png`, x, y: 0, w: 100, h: 100 }) as Element;
    const { session, settle } = await show([[picture("p", 0), picture("q", 200)]]);
    fireEvent.click(row(/2 pictures have no description/));
    for (const [id, said] of [["p", "A map"], ["q", "A boat"]] as const) {
      fireEvent.click(screen.getByRole("button", { name: /^Fix slide 2/ }));
      if (id === "p") expect(session.state.selection).toEqual(["p"]);
      fireEvent.change(screen.getByRole("textbox"), { target: { value: said } });
      fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
      await settle();
    }
    expect(session.deck.slides[1]!.elements.map((e) => e.alt)).toEqual(["A map", "A boat"]);
  });

  it("opens the field for a description with the focus in it, and Enter keeps the words", async () => {
    const { session, settle } = await show([[{ type: "image", id: "p", src: "assets/p.png", x: 0, y: 0, w: 100, h: 100 } as Element]]);
    fireEvent.click(row(/1 picture has no description/));
    fireEvent.click(screen.getByRole("button", { name: /^Fix slide 2/ }));
    const field = screen.getByRole("textbox", { name: /^Description of slide 2/ });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "A map of the river" } });
    const before = session.core.save();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(session.deck.slides[1]!.elements[0]!.alt).toBe("A map of the river");
    act(() => session.undo());
    expect(session.core.save()).toBe(before);
    act(() => session.redo());
    await settle();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Ready to present"));
  });

  it("draws the kinds that are well as lines that open nothing", async () => {
    await show([[words("a", "First", { size: 9 })]]);
    const list = screen.getAllByRole("list")[0]!;
    expect(within(list).getAllByRole("button")).toHaveLength(1);
    expect(within(list).getAllByRole("img", { name: "All well" }).length).toBeGreaterThan(5);
  });
});
