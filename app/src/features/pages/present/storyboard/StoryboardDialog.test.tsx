// The storyboard dialog: the slides a page would make, changed here before any exists, then made in one go.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, draftStoryboard, loadSlides } from "@kasten-slides/wasm";
import type { StoryEntry } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useDecks } from "../../../slides/store";
import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../workspace/store";
import { derive } from "../../../workspace/store-layout";
import { initialLayout } from "../../../workspace/tabs";
import { StoryboardDialog, StoryboardHost } from "./StoryboardDialog";
import { useStoryboard } from "./state";

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
});

const PATH = "projects/trip/pages/plan.md";
const PAGE = "## Plan\n\nBook early. Then pack.\n\n- flights\n- guesthouse\n\n## Budget\n\n- bed: 40\n\n## Photos\n\n![far](https://example.com/a.png)\n";

let vault: MemoryVault;
let entries: StoryEntry[];
/** The workspace's `openPath`, a spy. */
const openPath = () => useWorkspace.getState().openPath;

beforeEach(async () => {
  vault = new MemoryVault({ "projects/trip/_project.md": "---\ntitle: Trip\n---\n", [PATH]: `---\ntitle: Seaside trip\n---\n${PAGE}` });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), recent: [], toasts: [], openPath: vi.fn() });
  useDecks.setState({ list: [], loaded: false });
  entries = draftStoryboard({ page: PATH, title: "Seaside trip", markdown: PAGE });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useStoryboard.setState({ request: null });
});

const note = () => useWorkspace.getState().notes.find((n) => n.path === PATH)!;
const open = () => {
  useStoryboard.setState({ request: { note: note(), entries } });
  return render(<StoryboardDialog request={{ note: note(), entries }} />);
};
const slides = () => [...screen.getByRole("list", { name: "Slides" }).children] as HTMLElement[];
const titles = () => slides().map((row) => (within(row).getByRole("textbox", { name: /^Title of slide/ }) as HTMLInputElement).value);
/** The words of a slide's lines: its point, or its evidence line by line. */
const point = (n: number) => screen.getByRole("textbox", { name: `Point of slide ${n}` });
const evidence = (n: number) => within(slides()[n - 1]!).queryAllByRole("textbox", { name: new RegExp(`^Evidence of slide ${n}, line`) });
const lines = (n: number) => evidence(n).map((line) => line.textContent);
/** Types in a line, as the browser does it: the words are there, then it says so. */
const type = (line: HTMLElement, text: string) => {
  line.textContent = text;
  fireEvent.input(line);
};
const undo = () => fireEvent.keyDown(slides()[0]!, { key: "z", ctrlKey: true });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** Something in a slide's menu. */
const choose = (slide: string, what: string) => {
  click(`More for ${slide}`);
  fireEvent.click(screen.getByRole("menuitem", { name: new RegExp(`^${what}`) }));
};
const read = async (path: string) => DeckEngine.open((await vault.deck(path)).text).deck;

describe("the rows", () => {
  it("are the slides the page would make, each with its title, point, evidence and notes", () => {
    open();
    expect(titles()).toEqual(["Plan", "Budget", "Photos"]);
    const first = slides()[0]!;
    expect(point(1).textContent).toBe("Book early.");
    expect(lines(1)).toEqual(["flights", "guesthouse"]);
    expect(within(first).getByText("From Seaside trip › Plan")).toBeTruthy();
    expect(screen.getByText("3 slides after the title slide.")).toBeTruthy();
  });

  it("can be reordered with the buttons, which say which slide they move", () => {
    open();
    click("Move down: Plan");
    expect(titles()).toEqual(["Budget", "Plan", "Photos"]);
    click("Move up: Photos");
    expect(titles()).toEqual(["Budget", "Photos", "Plan"]);
    expect((screen.getByRole("button", { name: "Move up: Budget" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Move down: Plan" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("can be left out and put back, and are counted", () => {
    open();
    choose("Budget", "Leave out");
    expect(screen.getByText("2 slides after the title slide, 1 left out.")).toBeTruthy();
    expect(screen.getByText(/Left out: no slide is made/)).toBeTruthy();
    click("Put back: Budget");
    expect(screen.getByText("3 slides after the title slide.")).toBeTruthy();
  });

  it("can be rewritten where the words stand: the title, the point, a line of the evidence", async () => {
    open();
    fireEvent.change(screen.getByRole("textbox", { name: "Title of slide 1" }), { target: { value: "The plan" } });
    type(point(1), "Go *early*.");
    type(evidence(1)[0]!, "trains");
    expect(titles()[0]).toBe("The plan");
    expect(lines(1)).toEqual(["trains", "guesthouse"]);
    await act(async () => void click("Make the deck"));
    await screen.findByRole("region", { name: "What was made" });
    const deck = await read("projects/trip/decks/seaside-trip.deck");
    // A sign that was typed is a sign on the slide.
    expect(JSON.stringify(deck.slides[1])).toContain("Go *early*.");
    expect(JSON.stringify(deck.slides[1])).toContain("trains");
  });

  it("gives back the same Markdown when nothing was changed, so every slide stays in step with its page", async () => {
    const page = "## Plan\n\nBook **early**, see [the list](https://example.com).\n\n1. fl_ights 2 \\* 3\n   - `in` the *morning*\n2. [ ] guesthouse\n\n| a | b |\n| --- | :-: |\n| 1 | 2 |\n\n```js\nlet x;\n\nlet y;\n```\n\n$$\nx^2\n$$\n";
    entries = draftStoryboard({ page: PATH, title: "Seaside trip", markdown: page });
    open();
    // Every line is read as the browser would after a key that changed nothing.
    for (const line of screen.getAllByRole("textbox").filter((field) => field.tagName !== "INPUT")) fireEvent.input(line);
    await act(async () => void click("Make the deck"));
    await waitFor(() => expect(openPath()).toHaveBeenCalled());
    const deck = await read("projects/trip/decks/seaside-trip.deck");
    expect(deck.slides[1]?.elements.find((element) => element.source)?.source).toMatchObject({ section: "Plan", sync: true });
  });

  it("make a line with Enter, move it deeper with Tab and take it back with Backspace", () => {
    open();
    const caret = (line: HTMLElement, at: number) => {
      line.focus();
      document.getSelection()?.collapse(line.firstChild ?? line, at);
    };
    caret(evidence(1)[0]!, 2);
    fireEvent.keyDown(evidence(1)[0]!, { key: "Enter" });
    expect(lines(1)).toEqual(["fl", "ights", "guesthouse"]);
    expect(document.activeElement).toBe(evidence(1)[1]);
    fireEvent.keyDown(evidence(1)[1]!, { key: "Tab" });
    expect(evidence(1)[1]!.closest("li")!.style.paddingLeft).toContain("1 *");
    // Where it cannot go deeper, Tab goes on as everywhere.
    expect(fireEvent.keyDown(evidence(1)[1]!, { key: "Tab" })).toBe(true);
    caret(evidence(1)[1]!, 0);
    fireEvent.keyDown(evidence(1)[1]!, { key: "Backspace" });
    fireEvent.keyDown(evidence(1)[1]!, { key: "Backspace" });
    expect(lines(1)).toEqual(["flights", "guesthouse"]);
  });

  it("have one undo for each thing done, typing in a line being one", () => {
    open();
    type(evidence(1)[0]!, "t");
    type(evidence(1)[0]!, "trains");
    click("Move down: Plan");
    choose("Budget", "Leave out");
    undo();
    expect(screen.getByText("3 slides after the title slide.")).toBeTruthy();
    undo();
    expect(titles()).toEqual(["Plan", "Budget", "Photos"]);
    undo();
    expect(lines(1)).toEqual(["flights", "guesthouse"]);
    fireEvent.keyDown(slides()[0]!, { key: "z", ctrlKey: true, shiftKey: true });
    expect(lines(1)).toEqual(["trains", "guesthouse"]);
  });

  it("have a key for everything: on the picture, and in the fields", () => {
    open();
    const picture = (n: number) => slides()[n - 1]!.querySelector<HTMLElement>("[data-sb-picture]")!;
    picture(1).focus();
    fireEvent.keyDown(picture(1), { key: "ArrowDown" });
    expect(document.activeElement).toBe(picture(2));
    fireEvent.keyDown(picture(2), { key: "ArrowUp", altKey: true });
    expect(titles()).toEqual(["Budget", "Plan", "Photos"]);
    expect(document.activeElement).toBe(picture(1));
    fireEvent.keyDown(picture(1), { key: "x" });
    expect(screen.getByText("2 slides after the title slide, 1 left out.")).toBeTruthy();
    fireEvent.keyDown(picture(1), { key: "x" });
    fireEvent.keyDown(picture(1), { key: "m" });
    expect(titles()).toEqual(["Budget", "Photos"]);
    expect(document.activeElement).toBe(picture(1));
  });

  it("are drawn in the layout that is picked from the pictures of this slide", async () => {
    // A window that cannot tell what is in view draws every row.
    vi.stubGlobal("IntersectionObserver", undefined);
    open();
    const drawn = () => slides()[0]!.querySelector(".sb-frame")!.textContent;
    await waitFor(() => expect(drawn()).toContain("guesthouse"));
    type(evidence(1)[1]!, "tent");
    await waitFor(() => expect(drawn()).toContain("tent"));
    click("Layout: Plan");
    fireEvent.click(screen.getByRole("radio", { name: "Section" }));
    expect(screen.queryByRole("radio")).toBeNull();
    await act(async () => void click("Make the deck"));
    await screen.findByRole("region", { name: "What was made" });
    expect((await read("projects/trip/decks/seaside-trip.deck")).slides[1]?.layout).toBe("section");
  });

  it("can be opened again as they were left", () => {
    open();
    type(point(1), "Go early.");
    click("Cancel");
    expect(useStoryboard.getState().request).toBeNull();
    const action = useWorkspace.getState().toasts.at(-1)?.action;
    expect(action?.label).toBe("Open again");
    void action?.run();
    cleanup();
    render(<StoryboardHost />);
    expect(point(1).textContent).toBe("Go early.");
  });

  it("can be merged with the next, and the last cannot", () => {
    open();
    choose("Plan", "Merge with the next slide");
    expect(titles()).toEqual(["Plan", "Photos"]);
    expect(lines(1)).toEqual(["flights", "guesthouse", "bed: 40"]);
    expect(within(slides()[0]!).getByText("From Seaside trip › Plan + Seaside trip › Budget")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More for Photos" }));
    expect(screen.getByRole("menuitem", { name: /^Merge with the next slide/ }).getAttribute("aria-disabled")).toBe("true");
  });

  it("can be split at the line the cursor is in, and says what to do when nothing would stay before it", () => {
    open();
    evidence(1)[0]!.focus();
    choose("Plan", "Split at the cursor");
    expect(screen.getByRole("status").textContent).toContain("Put the cursor in the line that starts the next slide");
    evidence(1)[1]!.focus();
    fireEvent.keyDown(evidence(1)[1]!, { key: "Enter", ctrlKey: true });
    expect(titles()).toEqual(["Plan", "Plan (2)", "Budget", "Photos"]);
    expect(lines(1)).toEqual(["flights"]);
    expect(lines(2)).toEqual(["guesthouse"]);
    expect(within(slides()[1]!).getByText("Not from the page")).toBeTruthy();
  });
});

describe("making the deck", () => {
  it("makes it in the page's project from the rows that are not left out, and does not open it until the person has read what was left out", async () => {
    open();
    choose("Photos", "Leave out");
    fireEvent.change(screen.getByRole("textbox", { name: "Name of the deck" }), { target: { value: "Trip talk" } });
    await act(async () => void click("Make the deck"));
    const report = await screen.findByRole("region", { name: "What was made" });
    const [made] = await vault.decks();
    expect(made?.path).toBe("projects/trip/decks/trip-talk.deck");
    expect(made?.slides).toBe(3);
    expect(within(report).getByText(/Left out in the storyboard: Photos/)).toBeTruthy();
    expect(openPath()).not.toHaveBeenCalled();
  });

  it("opens the deck at once when there is nothing to report, and tells what it made", async () => {
    useStoryboard.setState({ request: { note: note(), entries: entries.slice(0, 2) } });
    render(<StoryboardDialog request={{ note: note(), entries: entries.slice(0, 2) }} />);
    await act(async () => void click("Make the deck"));
    await waitFor(() => expect(openPath()).toHaveBeenCalledWith("projects/trip/decks/seaside-trip.deck"));
    expect(useWorkspace.getState().toasts.map((t) => t.text).join(" ")).toContain("Made “Seaside trip” from 2 slides.");
    expect(useStoryboard.getState().request).toBeNull();
    const deck = await read("projects/trip/decks/seaside-trip.deck");
    expect(deck.slides).toHaveLength(3);
  });

  it("reports what the slides could not have before opening: a picture from the web, and what was left out here", async () => {
    open();
    choose("Budget", "Leave out");
    await act(async () => void click("Make the deck"));
    const report = await screen.findByRole("region", { name: "What was made" });
    expect(within(report).getByRole("list", { name: /Left out or not kept in step/ }).textContent).toContain("https://example.com/a.png");
    expect(within(report).getByText(/Left out in the storyboard: Budget/)).toBeTruthy();
    expect(openPath()).not.toHaveBeenCalled();
    fireEvent.click(within(report).getByRole("button", { name: "Open the deck" }));
    expect(openPath()).toHaveBeenCalledWith("projects/trip/decks/seaside-trip.deck");
    expect(useStoryboard.getState().request).toBeNull();
  });

  it("makes nothing when every slide is left out, and the page is never changed", async () => {
    open();
    for (const name of ["Plan", "Budget", "Photos"]) choose(name, "Leave out");
    expect((screen.getByRole("button", { name: "Make the deck" }) as HTMLButtonElement).disabled).toBe(true);
    expect(await vault.decks()).toEqual([]);
    expect((await vault.read(PATH)).text).toBe(`---\ntitle: Seaside trip\n---\n${PAGE}`);
  });

  it("uses the template and the shape that were chosen", async () => {
    open();
    await waitFor(() => expect((screen.getByRole("combobox", { name: "Template" }) as HTMLSelectElement).options.length).toBeGreaterThan(1));
    fireEvent.change(screen.getByRole("combobox", { name: "Template" }), { target: { value: "Dark" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Slide shape" }), { target: { value: "4:3" } });
    await act(async () => void click("Make the deck"));
    await screen.findByRole("region", { name: "What was made" });
    const [made] = await vault.decks();
    const deck = await read(made!.path);
    expect(deck.theme.name).toBe("Dark");
    expect(deck.size).toEqual({ w: 960, h: 720 });
  });
});

describe("the host", () => {
  it("shows the dialog only while it is asked for", () => {
    const { container } = render(<StoryboardHost />);
    expect(container.textContent).toBe("");
    act(() => useStoryboard.getState().show({ note: note(), entries }));
    expect(screen.getByRole("dialog", { name: "Turn sections into a deck" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(useStoryboard.getState().request).toBeNull();
  });
});
