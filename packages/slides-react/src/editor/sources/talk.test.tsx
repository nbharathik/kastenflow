// A deck made from a talk page, after the page changed: the review shows its slides as they are and as the page would make them, what the person
// takes is one step of undo, and a quiet line says so when the deck is opened.

import { DeckEngine, TalkMaker, talkPlan } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { type FakePages, withPages } from "../../pages/fake-pages.ts";
import { newDeck } from "../../test/engine.ts";
import { Dialogs, preloadDialogs } from "../dialogs/Dialogs.tsx";
import type { SlidesHost } from "../host.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { PageNewsLine } from "./PageNewsLine.tsx";
import { applyReview, offered, reviewSources } from "./review.ts";

const PATH = "library/talk.md";
const PAGE = "## Why\n\n- costs\n- speed\n\n## How\n\n- first\n- then\n\n## Next\n\n- more\n- of it\n";
/** "Why" and "How" say something else, "Next" is gone and "Last" is new. */
const CHANGED = "## Why\n\n- costs\n- haste\n\n## How\n\n- first\n- after\n\n## Last\n\n- thanks for coming\n- questions are welcome\n";

let session: EditorSession | null = null;
let pages: FakePages;
let host: MemoryHost;
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  void session?.dispose();
  session = null;
});

/** The deck of the page, with a slide of the person's own after it. */
async function made(): Promise<EditorSession> {
  (await newDeck("Loads the engine", "Light")).dispose();
  const maker = TalkMaker.create("Light");
  const engine = DeckEngine.open(maker.text(talkPlan(PAGE, "Tools"), { page: PATH, id: "n-1", title: "Tools" }, {}, 3));
  maker.dispose();
  engine.apply("add_slide", { layout: "title-body" });
  host = new MemoryHost();
  pages = withPages(host, [{ path: PATH, id: "n-1", title: "Tools", markdown: PAGE }]);
  session = new EditorSession(engine, host, { saveDelay: 60_000 });
  return session;
}

const slideOf = (from: EditorSession, section: string) => from.deck.slides.find((slide) => slide.talk?.section === section)!;

describe("the slides of a talk whose page changed", () => {
  it("offers what nobody changed and what is new, and leaves the rest to the person", async () => {
    const here = await made();
    const how = slideOf(here, "How").id;
    here.core.apply("set_notes", { slide: how, notes: "Slowly." });
    pages.edit(PATH, `${CHANGED}`.replace("## Last", "## Next\n\n- more\n- of it\n\n## Last"));
    const rows = await reviewSources(here);
    expect(rows.map((row) => [row.state, row.section])).toEqual([
      ["update", "Why"],
      ["edited", "How"],
      ["new", "Last"],
    ]);
    expect([...offered(rows)]).toEqual([rows[0]!.key, rows[2]!.key]);
    expect(rows.every((row) => row.made !== null)).toBe(true);
    expect(pages.reads.get(PATH)).toBe(1);

    const [before, mine, own] = [JSON.stringify(here.deck), slideOf(here, "How"), here.deck.slides.at(-1)];
    expect(applyReview(here, rows, offered(rows))).toEqual({ updated: 1, replaced: 0, added: 1, removed: 0, kept: 1 });
    expect(JSON.stringify(slideOf(here, "Why").elements)).toContain("haste");
    expect(slideOf(here, "How").elements).toEqual(mine.elements);
    expect(slideOf(here, "How").notes).toBe("Slowly.");
    expect(here.deck.slides.at(-1)).toEqual(own);
    expect(await reviewSources(here)).toEqual([]);
    act(() => here.undo());
    expect(JSON.stringify(here.deck)).toBe(before);
  });

  it("finds a page that was moved, and only says so when it is gone", async () => {
    const here = await made();
    pages.remove(PATH);
    pages.pages.set("projects/moved.md", { path: "projects/moved.md", id: "n-1", title: "Tools", markdown: PAGE.replace("speed", "haste") });
    expect((await reviewSources(here)).map((row) => row.state)).toEqual(["update"]);
    pages.pages.clear();
    const rows = await reviewSources(here);
    expect(rows.map((row) => row.state)).toEqual(["missing"]);
    const before = JSON.stringify(here.deck);
    applyReview(here, rows, new Set(rows.map((row) => row.key)));
    expect(JSON.stringify(here.deck)).toBe(before);
  });

  it("is one dialog, with a tick for each", async () => {
    await preloadDialogs();
    const here = await made();
    pages.edit(PATH, PAGE.replace("- speed", "- haste").replace("## How\n\n- first\n- then\n\n", ""));
    const ui = new EditorUi();
    render(<Dialogs session={here} ui={ui} />);
    act(() => ui.openDialog("review-sources"));
    const box = await screen.findByRole("dialog", { name: "Review slides made from pages" });
    const gone = await within(box).findByRole("checkbox", { name: /^Take out slide/ });
    expect((gone as HTMLInputElement).checked).toBe(false);
    fireEvent.click(gone);
    fireEvent.click(within(box).getByRole("button", { name: "Update 2 slides" }));
    await waitFor(() => expect(ui.state.dialog).toBeNull());
    expect(here.deck.slides.some((slide) => slide.talk?.section === "How")).toBe(false);
    expect(host.notices.at(-1)).toBe("Updated 1 slide from its page. Took out 1 slide.");
  });
});

describe("the line that says a page has changed", () => {
  const line = (here: EditorSession): EditorUi => {
    const ui = new EditorUi();
    render(<PageNewsLine session={here} ui={ui} />);
    return ui;
  };
  const settled = (): Promise<void> => act(() => new Promise<void>((done) => void setTimeout(done, 900)));

  it("goes by itself when the slides are updated outside the review, and comes back with the undo", async () => {
    const here = await made();
    pages.edit(PATH, PAGE.replace("- speed", "- haste"));
    line(here);
    await screen.findByRole("button", { name: /Review/ }, { timeout: 4000 });
    const rows = await reviewSources(here);
    act(() => void applyReview(here, rows, offered(rows)));
    await settled();
    expect(screen.queryByRole("button", { name: /Review/ })).toBeNull();
    act(() => here.undo());
    await screen.findByRole("button", { name: /Review/ }, { timeout: 4000 });
  });

  it("says how many slides are older, leads to the review, and stays closed until the page changes again", async () => {
    const here = await made();
    const before = JSON.stringify(here.deck);
    pages.edit(PATH, PAGE.replace("- speed", "- haste").replace("- then", "- after"));
    const ui = line(here);
    const review = await screen.findByRole("button", { name: "2 slides are older than their page. Review" }, { timeout: 4000 });
    expect(pages.reads.get(PATH)).toBe(1);
    fireEvent.click(review);
    expect(ui.state.dialog).toBe("review-sources");
    act(() => ui.openDialog(null));
    fireEvent.click(await screen.findByRole("button", { name: /^Close until/ }));
    expect(screen.queryByRole("button", { name: /Review/ })).toBeNull();
    await settled();
    expect(JSON.stringify(here.deck)).toBe(before);

    cleanup();
    line(here);
    await settled();
    expect(screen.queryByRole("button", { name: /Review/ })).toBeNull();
    cleanup();
    pages.edit(PATH, PAGE.replace("- speed", "- pace"));
    line(here);
    await screen.findByRole("button", { name: "1 slide is older than its page. Review" }, { timeout: 4000 });
  });

  it("shows nothing for a page that says the same, one that cannot be read, and a host without pages", async () => {
    const here = await made();
    line(here);
    await settled();
    pages.remove(PATH);
    cleanup();
    line(here);
    await settled();
    delete (host as SlidesHost).readPage;
    cleanup();
    line(here);
    await settled();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
