// The layouts an empty slide offers: there while it is empty, gone with the first thing on it, reached with the keys, and only ever on the slide
// being edited.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { openDeck } from "../../filmstrip/test-support.ts";
import { layoutItems } from "../../menus/items-layout.ts";
import { addSlide } from "../../new-slide.ts";
import { Workspace } from "../../SlidesEditor.tsx";
import { setOffersLayouts } from "./pref.ts";

afterEach(() => {
  cleanup();
  setOffersLayouts(true);
});

async function open() {
  const made = await openDeck({ slides: 1 });
  const view = render(<Workspace session={made.session} ui={made.ui} />);
  act(() => made.ui.setZoom(1));
  act(() => void addSlide(made.session, made.ui, { layout: "blank" }));
  const all = (selector: string) => [...view.container.querySelectorAll<HTMLElement>(selector)];
  const stage = all(".ks-stage")[0]!;
  return { ...made, all, stage, offered: () => all(".ks-offer-item") };
}

describe("an empty blank slide", () => {
  it("offers five layouts, on the slide and nowhere else", async () => {
    const { all, offered } = await open();
    expect(offered()).toHaveLength(5);
    expect(all(".ks-offer")).toHaveLength(1);
    expect(all(".ks-stage .ks-offer")).toHaveLength(1);
  });

  it("takes the layout pressed in one step, ready for its title", async () => {
    const { session, offered } = await open();
    fireEvent.click(offered()[0]!);
    expect(session.slide.layout).toBe("title-body");
    expect(session.state.selection).toEqual([session.slide.elements[0]!.id]);
    expect(offered()).toHaveLength(0);
    act(() => session.undo());
    expect(session.slide.elements).toHaveLength(0);
    expect(offered()).toHaveLength(5);
  });

  it("is reached with Tab, gone through with the arrows and left with Escape", async () => {
    const { stage, offered, session } = await open();
    stage.focus();
    fireEvent.keyDown(stage, { key: "Tab" });
    expect(document.activeElement).toBe(offered()[0]);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(offered()[1]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.activeElement).toBe(stage);
    expect(session.slide.elements).toHaveLength(0);
  });

  it.each(["H", "/"])("still begins a title with a letter, and no list stands beside the offer: %s", async (key) => {
    const { session, stage, all, offered } = await open();
    stage.focus();
    fireEvent.keyDown(stage, { key });
    expect(session.state.editing).toBe(session.slide.elements[0]!.id);
    expect(JSON.stringify(session.slide.elements[0])).toContain(`"${key}"`);
    expect(offered()).toHaveLength(0);
    expect(all(".ks-offer")).toHaveLength(0);
  });

  it("offers nothing once something is put on it, or while a tool is in hand", async () => {
    const { session, offered } = await open();
    act(() => session.setTool("text"));
    expect(offered()).toHaveLength(0);
    act(() => session.setTool("select"));
    expect(offered()).toHaveLength(5);
    act(() => void session.elements.insert([{ type: "shape", id: "", shape: "rect", x: 10, y: 10, w: 80, h: 80 } as never]));
    expect(offered()).toHaveLength(0);
  });

  it("offers nothing once that is switched off in the layout menu", async () => {
    const { session, ui, offered } = await open();
    const row = () => layoutItems({ session, ui }).find((item) => typeof item === "object" && "label" in item && item.label === "Offer layouts on an empty slide") as unknown as { checked: boolean; run(): void };
    expect(row().checked).toBe(true);
    act(() => row().run());
    expect(offered()).toHaveLength(0);
    expect(row().checked).toBe(false);
  });
});
