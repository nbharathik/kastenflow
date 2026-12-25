// Asking before an export: nothing is asked when there is nothing to look at; when there is, the dialog says what, and the person goes on
// anyway, shows the thing, or cancels. The same look before a talk, when it is asked for.

import type { Element } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultActions } from "../actions.ts";
import { type Kit, mountDialogs } from "../dialogs/test-kit.tsx";
import { lintOf } from "../lint/service.ts";
import { askOf, asksFirst, checkShow } from "./gate.ts";

let kit: Kit | null = null;
afterEach(() => {
  cleanup();
  if (kit) lintOf(kit.session).dispose();
  void kit?.session.dispose();
  kit = null;
});

const missing = { type: "image", id: "gone", src: "assets/gone.png", alt: "A picture", x: 100, y: 200, w: 100, h: 100 } as Element;
const web = { type: "embed", id: "web", url: "https://example.com/", x: 400, y: 200, w: 200, h: 120 } as Element;
const fine = { type: "text", id: "t", x: 100, y: 100, w: 300, h: 60, text: { paragraphs: [{ runs: [{ t: "Hello" }] }] } } as Element;

async function open(elements: Element[]): Promise<Kit> {
  kit = await mountDialogs({
    elements,
    prepare: (engine) => {
      const cover = engine.deck.slides[0]!;
      engine.apply("set_text", { slide: cover.id, id: cover.elements.find((e) => e.placeholder === "subtitle")!.id, markdown: "A subtitle" });
    },
  });
  return kit;
}

const dialog = (name: RegExp | string) => screen.findByRole("dialog", { name });

/** A host that takes its time to read a picture, until it is told what comes of it. */
function slowly(here: Kit): { answer(bytes: Uint8Array | undefined): void; fail(why: string): void } {
  let settle!: { resolve(bytes: Uint8Array | undefined): void; reject(why: Error): void };
  const reading = new Promise<Uint8Array | undefined>((resolve, reject) => (settle = { resolve, reject }));
  here.host.readImage = () => reading;
  return { answer: (bytes) => settle.resolve(bytes), fail: (why) => settle.reject(new Error(why)) };
}

describe("asksFirst", () => {
  it("asks nothing, and opens no dialog, when there is nothing to look at", async () => {
    const here = await open([fine]);
    expect(await asksFirst(here.session, here.ui, "pptx", vi.fn())).toBe(false);
    expect(here.ui.state.dialog).toBeNull();
    expect(askOf(here.ui)).toBeUndefined();
  });

  it("asks first when there is something, and does not go on until the person says so", async () => {
    const here = await open([missing]);
    const go = vi.fn();
    expect(await asksFirst(here.session, here.ui, "pptx", go)).toBe(true);
    expect(go).not.toHaveBeenCalled();
    expect(here.ui.state.dialog).toBe("preflight");
    const box = await dialog("Before you export");
    expect(within(box).getByText(/gone\.png/)).toBeTruthy();
    fireEvent.click(within(box).getByRole("button", { name: "Export anyway" }));
    expect(go).toHaveBeenCalledTimes(1);
    expect(here.ui.state.dialog).toBeNull();
  });

  it("asks nothing when the check itself cannot be made", async () => {
    const here = await open([fine]);
    const broken = Object.create(here.session, { host: { get: () => { throw new Error("no host"); } } });
    expect(await asksFirst(broken, here.ui, "pptx", vi.fn())).toBe(false);
    expect(here.ui.state.dialog).toBeNull();
  });
});

describe("checkShow", () => {
  it("says what a talk would miss and what it needs, and presents from there; Cancel goes nowhere", async () => {
    const here = await open([missing, web]);
    const present = vi.fn();
    here.ui.actions = { present };
    await checkShow(here.session, here.ui);
    let box = await dialog("Before you present");
    expect(within(box).getByText(/gone\.png/)).toBeTruthy();
    // No file is made, so nothing is said to change in one.
    expect(within(box).getByRole("region", { name: "What the talk needs" }).textContent).toContain("they need a network");
    fireEvent.click(within(box).getByRole("button", { name: "Cancel" }));
    expect(present).not.toHaveBeenCalled();
    expect(here.ui.state.dialog).toBeNull();
    await checkShow(here.session, here.ui);
    box = await dialog("Before you present");
    fireEvent.click(within(box).getByRole("button", { name: "Present anyway" }));
    expect(present).toHaveBeenCalledWith("start");
  });

  it("opens on a check that takes long, and says what it found when it is done", async () => {
    const here = await open([missing]);
    const reading = slowly(here);
    await checkShow(here.session, here.ui);
    const box = await dialog("Before you present");
    expect(within(box).getByText("Checking the deck…")).toBeTruthy();
    // Nothing is known to be wrong yet, so nothing is done "anyway".
    expect(within(box).getByRole("button", { name: "Present" })).toBeTruthy();
    reading.answer(undefined);
    expect(await within(box).findByText(/gone\.png/)).toBeTruthy();
    expect(within(box).getByRole("button", { name: "Present anyway" })).toBeTruthy();
  });

  it("opens too when there is nothing to fix, since it was asked for", async () => {
    const here = await open([fine]);
    await checkShow(here.session, here.ui);
    const box = await dialog("Before you present");
    expect(within(box).getByText("Nothing to fix.")).toBeTruthy();
    expect(within(box).getByRole("button", { name: "Present" })).toBeTruthy();
  });
});

describe("the dialog", () => {
  it("lists the problem with a Show that goes to the slide and selects the element, and leaves the export for later", async () => {
    const here = await open([missing]);
    const go = vi.fn();
    const slide = here.session.state.slideId;
    act(() => here.session.goTo(here.session.deck.slides[0]!.id));
    await asksFirst(here.session, here.ui, "pdf", go);
    const box = await dialog("Before you export");
    fireEvent.click(within(box).getByRole("button", { name: /^Show on slide 2/ }));
    expect(here.session.state.slideId).toBe(slide);
    expect(here.session.state.selection).toEqual(["gone"]);
    expect(here.ui.state.dialog).toBeNull();
    expect(go).not.toHaveBeenCalled();
  });

  it("lists only the missing pictures for an export, not what the format changes or what was not looked at", async () => {
    const embed = { type: "embed", id: "e", url: "https://example.com", poster: "assets/gone.png", x: 100, y: 200, w: 300, h: 200 } as Element;
    const here = await open([embed]);
    await asksFirst(here.session, here.ui, "pptx", vi.fn());
    const box = await dialog("Before you export");
    expect(within(box).getByText(/gone\.png/)).toBeTruthy();
    expect(within(box).queryByRole("region", { name: "What changes in the file" })).toBeNull();
    expect(within(box).queryByRole("region", { name: "Not checked" })).toBeNull();
  });
});

describe("the default actions of a window", () => {
  it("export waits for the person when the check finds something, and delivers when they go on", async () => {
    const here = await open([missing]);
    const actions = defaultActions(here.session, here.host, here.ui);
    actions.exportAs?.("markdown");
    const box = await dialog("Before you export");
    expect(here.host.delivered).toHaveLength(0);
    await act(async () => void fireEvent.click(within(box).getByRole("button", { name: "Export anyway" })));
    await waitFor(() => expect(here.host.delivered).toHaveLength(1));
    expect(here.host.delivered[0]?.name).toMatch(/\.md$/);
  });

  it("export delivers at once, with no question, when the check finds nothing", async () => {
    const here = await open([fine]);
    defaultActions(here.session, here.host, here.ui).exportAs?.("markdown");
    await waitFor(() => expect(here.host.delivered).toHaveLength(1));
    expect(here.ui.state.dialog).toBeNull();
  });

  it("shows the look at the pictures as a part of the export, which can be cancelled then: nothing is asked, and no file is made", async () => {
    const here = await open([missing]);
    const reading = slowly(here);
    defaultActions(here.session, here.host, here.ui).exportAs?.("markdown");
    const now = here.ui.exporting.getSnapshot();
    expect(now).toMatchObject({ doing: "Checking the pictures", done: 0, total: 1 });
    now?.cancel?.();
    await waitFor(() => expect(here.ui.exporting.getSnapshot()).toBeNull());
    reading.answer(undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(here.ui.state.dialog).toBeNull();
    expect(here.host.delivered).toHaveLength(0);
  });

  it("export is not asked about where there is no window to ask in", async () => {
    const here = await open([missing]);
    defaultActions(here.session, here.host).exportAs?.("markdown");
    await waitFor(() => expect(here.host.delivered).toHaveLength(1));
  });
});

describe("printing", () => {
  it("asks about a missing picture first too, and prints when the person goes on", async () => {
    const here = await open([missing]);
    const print = vi.spyOn(here.session.exports, "print").mockResolvedValue();
    act(() => defaultActions(here.session, here.host, here.ui).print?.());
    const box = await dialog("Before you export");
    expect(await within(box).findByText(/gone\.png/)).toBeTruthy();
    expect(print).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole("button", { name: "Export anyway" }));
    expect(print).toHaveBeenCalledTimes(1);
  });
});
